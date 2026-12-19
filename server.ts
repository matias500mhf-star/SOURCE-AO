/**
 * Source AO Enterprise Gateway & Real-Time Sync API
 * Designed for https://comercialhmatiasps.com/source-ao/index.html
 */

import 'dotenv/config';
import express, { Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { db } from './src/server/db.ts';
import { constantTimeEqual, createSessionToken, hashPassword, hashSessionToken, isAllowedOrigin, parseCookie, verifyPassword } from './src/server/security.ts';
import { SOURCE_AO_SDK_JS } from './src/server/sdkCode.ts';
import { SOURCE_AO_OPENAPI_SPEC } from './src/server/openapi.ts';
import { SOURCE_AO_SDK_D_TS } from './src/server/sdkTypes.ts';
import { sourceAo } from './src/server/sourceAoEngine.ts';
import { throughputTracker } from './src/server/throughputTracker.ts';
import { runAngolaSearchGrounding } from './src/server/geminiGrounding.ts';
import { createSessionStore } from './src/server/sessionStore.ts';

async function verifyTurnstileToken(token: string, remoteIp?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret || !token) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) body.set('remoteip', remoteIp);
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return false;
  const result = await response.json() as { success?: boolean; hostname?: string };
  const allowedHosts = new Set([
    'comercialhmatiasps.com',
    'www.comercialhmatiasps.com',
    ...(process.env.TURNSTILE_ALLOWED_HOSTNAMES || '').split(',').map((host) => host.trim().toLowerCase()).filter(Boolean),
  ]);
  return result.success === true && allowedHosts.has(String(result.hostname || '').toLowerCase());
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface SSEClient {
  id: string;
  res: Response;
  ip: string;
  origin: string;
  channel: string;
  userId?: string;
  connectedAt: string;
}

const sseClients = new Map<string, SSEClient>();
const serverStartTime = Date.now();
let totalApiRequests = 0;
let totalSyncEvents = 0;

export function broadcastSSE(event: string, data: any, targetChannel?: string) {
  const packet = JSON.stringify({ event, data, timestamp: new Date().toISOString() });
  const message = `event: message\ndata: ${packet}\n\n`;

  sseClients.forEach((client) => {
    if (!targetChannel || targetChannel === 'global' || client.channel === targetChannel) {
      try {
        client.res.write(message);
      } catch (err) {
        console.error('Error writing to SSE client:', client.id, err);
      }
    }
  });
}

// Keep-alive heartbeat every 15 seconds
setInterval(() => {
  const pingPacket = JSON.stringify({ event: 'ping', data: { serverTime: new Date().toISOString(), clientsCount: sseClients.size } });
  sseClients.forEach((client) => {
    try {
      client.res.write(`event: ping\ndata: ${pingPacket}\n\n`);
    } catch {
      // Handled on close
    }
  });
}, 15000);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const PORT = parseInt(process.env.PORT || '3000', 10);

  // Request counter & telemetry tracker
  app.use((req, res, next) => {
    totalApiRequests++;
    throughputTracker.recordRequest(req.path);
    next();
  });

  // Exact-origin CORS allowlist. Wildcards and substring matches are deliberately rejected.
  const secureCookies = process.env.NODE_ENV === 'production';
  const allowedOrigins = [
    'https://comercialhmatiasps.com',
    'https://www.comercialhmatiasps.com',
    'https://source-ao-api-184561456984.europe-west1.run.app',
    ...(process.env.SOURCE_AO_ALLOWED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean),
    ...(!secureCookies ? ['http://localhost:3000', 'http://localhost:5173'] : []),
  ];
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin || isAllowedOrigin(origin, allowedOrigins)) return callback(null, true);
      return callback(new Error('CORS origin not allowed'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'x-client-version', 'x-client-platform', 'x-source-ao-bootstrap'],
  }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  // Shared persistent sessions: production refuses to start without a configured Redis-compatible store.
  const sessions = createSessionStore(process.env);
  const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
  const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;
  const SESSION_COOKIE = 'sourceao_session';
  const requestUser = async (req: Request) => {
    const rawToken = parseCookie(req.headers.cookie, SESSION_COOKIE);
    if (!rawToken) return undefined;
    const tokenDigest = hashSessionToken(rawToken);
    const session = await sessions.get(`sourceao:session:${tokenDigest}`);
    if (!session) return undefined;
    const user = db.findUserById(session.userId);
    if (!user) await sessions.delete(`sourceao:session:${tokenDigest}`);
    return user;
  };

  // Default-deny API access: only explicitly listed public intake and discovery routes bypass auth.
  const publicApiRoutes: Array<{ method: string; path: RegExp }> = [
    { method: 'GET', path: /^\/api\/(health|openapi\.json|openapi\.yaml|search|search-intelligence|procurement-mission|opportunities|catalog|automation\/status|source-ao\/catalog|source-ao\/catalog\.json|public-intake\/config)$/ },
    { method: 'GET', path: /^\/api\/purchase-orders\/(?!export$)[^/]+$/ },
    { method: 'GET', path: /^\/api\/website-leads\/config$/ },
    { method: 'GET', path: /^\/api\/auth\/me$/ },
    { method: 'POST', path: /^\/api\/(sourcing-requests|partner-applications|website-leads|forms\/submit|sourcing\/commercial-order)$/ },
    { method: 'POST', path: /^\/api\/auth\/(login|logout|bootstrap-admin)$/ },
  ];
  const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
  app.use('/api', async (req: Request, res: Response, next) => {
    try {
    const requestPath = req.originalUrl.split('?')[0];
    if (req.method === 'POST' && requestPath === '/api/auth/register') {
      return res.status(410).json({ error: 'Public registration is disabled. Administrator accounts must be provisioned securely.' });
    }
    const isPublic = publicApiRoutes.some((rule) => rule.method === req.method && rule.path.test(requestPath));
    if (isPublic) {
      if (requestPath === '/api/auth/me') {
        const user = await requestUser(req);
        if (user) (req as Request & { sourceAoUser?: any }).sourceAoUser = user;
      }
      const isLogin = requestPath === '/api/auth/login';
      const isLogout = requestPath === '/api/auth/logout';
      const isBootstrap = requestPath === '/api/auth/bootstrap-admin';
      const isPublicWrite = req.method === 'POST' && !isLogin && !isLogout && !isBootstrap;
      const isTrackingLookup = req.method === 'GET' && /^\/api\/purchase-orders\/(?!export$)[^/]+$/.test(requestPath);
      if (isPublicWrite) {
        const turnstileSecret = process.env.TURNSTILE_SECRET_KEY?.trim();
        if (!turnstileSecret && process.env.NODE_ENV === 'production') {
          return res.status(503).json({ error: 'Public intake protection is not configured. Contact the site administrator.' });
        }
        if (turnstileSecret) {
          const token = String(req.body?.['cf-turnstile-response'] || req.body?.turnstileToken || req.body?.turnstile_token || '').trim();
          try {
            const valid = await verifyTurnstileToken(token, req.ip);
            if (!valid) return res.status(403).json({ error: 'Human verification failed. Please try again.' });
          } catch {
            return res.status(503).json({ error: 'Human verification is temporarily unavailable.' });
          }
        }
      }
      if (isLogin || isBootstrap || isPublicWrite || isTrackingLookup) {
        const limit = isLogin ? 10 : isBootstrap ? 3 : isTrackingLookup ? 60 : 30;
        const windowMs = 15 * 60 * 1000;
        const bucketKey = (isLogin ? 'login:' : isBootstrap ? 'bootstrap:' : isTrackingLookup ? 'tracking:' : 'intake:') + (req.ip || 'unknown');
        const current = rateLimitBuckets.get(bucketKey);
        if (!current || current.resetAt <= Date.now()) {
          rateLimitBuckets.set(bucketKey, { count: 1, resetAt: Date.now() + windowMs });
        } else {
          current.count += 1;
          if (current.count > limit) {
            res.setHeader('Retry-After', String(Math.ceil((current.resetAt - Date.now()) / 1000)));
            return res.status(429).json({ error: 'Too many requests. Try again later.' });
          }
        }
      }
      return next();
    }
    const user = await requestUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });
    (req as Request & { sourceAoUser?: any }).sourceAoUser = user;
    if (user.role !== 'admin') return res.status(403).json({ error: 'Administrator permission required.' });
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin');
      if (!origin || !isAllowedOrigin(origin, allowedOrigins) || req.get('sec-fetch-site') === 'cross-site') {
        return res.status(403).json({ error: 'Request origin rejected.' });
      }
    }
    return next();
    } catch (error) {
      console.error('Authentication middleware failed:', error);
      return res.status(503).json({ error: 'Authentication service temporarily unavailable.' });
    }
  });

  // ==========================================
  // SERVE STANDALONE CLIENT SDK SCRIPT & OPENAPI CONTRACT
  // ==========================================
  app.get('/source-ao-sdk.js', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.send(SOURCE_AO_SDK_JS);
  });

  app.get('/source-ao-sdk.esm.js', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Access-Control-Allow-Origin', '*');
    // Wrap as ES Module export
    const esmCode = `${SOURCE_AO_SDK_JS}\nexport const SourceAOClient = window.SourceAOClient || self.SourceAOClient;\nexport default SourceAOClient;`;
    res.send(esmCode);
  });

  app.get('/source-ao-sdk.d.ts', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.send(SOURCE_AO_SDK_D_TS);
  });

  // Drop-in PR #327 smart-rfq.js integration connected to live POST /api/sourcing-requests
  app.get('/source-ao/smart-rfq.js', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Access-Control-Allow-Origin', '*');
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
    const defaultOrigin = `${proto}://${host}`;
    const script = `/**
 * Source AO by HMATIAS — smart-rfq.js (PR #327 Live Backend Bridge)
 * Connects #smart-rfq-form / [data-smart-rfq-form] directly to POST /api/sourcing-requests
 */
(function () {
  const DEFAULT_API = '${defaultOrigin}';
  function getApiBase() {
    const cfg = window.SOURCE_AO_RUNTIME || window.SOURCE_AO_CONFIG || window.HMATIAS_RUNTIME_CONFIG || {};
    return String(cfg.apiBaseUrl || cfg.apiBase || DEFAULT_API).replace(/\\/+$/, '');
  }
  function makeToken() {
    if (window.crypto && crypto.randomUUID) return 'tok_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    return 'tok_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  async function submitSmartRfq(payload) {
    const apiBase = getApiBase();
    const clientToken = payload.client_token || makeToken();
    const res = await fetch(apiBase + '/api/sourcing-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ client_token: clientToken, origin: 'smart-rfq-pr327', language: 'pt' }, payload)),
    });
    const data = await res.json().catch(() => ({ ok: false, error: 'HTTP ' + res.status }));
    if (!res.ok || !data.ok) throw new Error(data.error || 'Falha ao registar RFQ');
    const ref = data.request && data.request.reference;
    const trackingUrl = apiBase + '/?preview=portal&track=' + encodeURIComponent(ref || '');
    return Object.assign({}, data, { tracking_url: trackingUrl, whatsapp_url: 'https://wa.me/244948806673?text=' + encodeURIComponent('HMATIAS Source AO · ' + ref + '\\nAcompanhar: ' + trackingUrl) });
  }
  function bindForms() {
    document.querySelectorAll('#smart-rfq-form, [data-smart-rfq-form]').forEach(function (form) {
      if (form.__smartRfqBound) return;
      form.__smartRfqBound = true;
      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        const fd = new FormData(form);
        const statusEl = form.querySelector('[data-smart-rfq-status]') || document.querySelector('#smart-rfq-status');
        try {
          if (statusEl) statusEl.textContent = 'A enviar pedido para a HMATIAS...';
          const result = await submitSmartRfq({
            product: String(fd.get('product') || fd.get('item') || '').trim(),
            quantity: Number(fd.get('quantity') || 1),
            unit: String(fd.get('unit') || 'unid.'),
            location: String(fd.get('location') || 'Luanda'),
            urgency: String(fd.get('urgency') || 'normal'),
            requester_name: String(fd.get('name') || fd.get('requester_name') || '').trim(),
            company: String(fd.get('company') || '').trim(),
            email: String(fd.get('email') || '').trim(),
            phone: String(fd.get('phone') || fd.get('whatsapp') || '').trim(),
            notes: String(fd.get('notes') || fd.get('message') || '').trim(),
            website: String(fd.get('website') || '').trim(),
          });
          if (statusEl) {
            statusEl.textContent = '';
            statusEl.appendChild(document.createTextNode('Confirmado: '));
            const strong = document.createElement('strong');
            strong.textContent = String((result.request && result.request.reference) || '');
            statusEl.appendChild(strong);
            statusEl.appendChild(document.createTextNode(' · '));
            const trackLink = document.createElement('a');
            trackLink.href = result.tracking_url;
            trackLink.target = '_blank';
            trackLink.rel = 'noreferrer';
            trackLink.textContent = 'Acompanhar RFQ';
            statusEl.appendChild(trackLink);
            statusEl.appendChild(document.createTextNode(' · '));
            const waLink = document.createElement('a');
            waLink.href = result.whatsapp_url;
            waLink.target = '_blank';
            waLink.rel = 'noreferrer';
            waLink.textContent = 'WhatsApp';
            statusEl.appendChild(waLink);
          }
          form.reset();
        } catch (err) {
          if (statusEl) statusEl.textContent = 'Erro: ' + (err && err.message ? err.message : 'Tente novamente');
        }
      });
    });
  }
  window.SourceAOSmartRfq = { submit: submitSmartRfq, bindForms: bindForms };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindForms);
  else bindForms();
})();
`;
    res.send(script);
  });

  // OpenAPI Specification (JSON & YAML)
  app.get('/api/openapi.json', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json(SOURCE_AO_OPENAPI_SPEC);
  });

  app.get('/api/openapi.yaml', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/yaml; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    // Convert JSON to formatted YAML representation
    const toYaml = (obj: any, indent = 0): string => {
      const pad = ' '.repeat(indent);
      if (obj === null || obj === undefined) return 'null\n';
      if (typeof obj === 'string') return `"${obj.replace(/"/g, '\\"')}"\n`;
      if (typeof obj === 'number' || typeof obj === 'boolean') return `${obj}\n`;
      if (Array.isArray(obj)) {
        if (obj.length === 0) return '[]\n';
        return '\n' + obj.map(item => `${pad}- ${typeof item === 'object' && item !== null ? toYaml(item, indent + 2).trimStart() : toYaml(item, 0)}`).join('');
      }
      return '\n' + Object.entries(obj).map(([key, val]) => `${pad}${key}: ${toYaml(val, indent + 2)}`).join('');
    };
    res.send(toYaml(SOURCE_AO_OPENAPI_SPEC));
  });

  // ==========================================
  // AUTHENTICATION & TOKEN HELPER
  // ==========================================
  const authenticateRequest = (req: Request): { user?: any; apiKey?: any } => {
    const user = (req as Request & { sourceAoUser?: any }).sourceAoUser;
    return user ? { user } : {};
  };

  // ==========================================
  // API ROUTES
  // ==========================================

  // System Health & Gateway Information (supports both /health and /api/health)
  // System Health & Gateway Information (supports both /health and /api/health)
  const healthHandler = (req: Request, res: Response) => {
    const uptimeSeconds = Math.floor((Date.now() - serverStartTime) / 1000);
    const nowIso = new Date().toISOString();
    res.json({
      ok: true,
      service: 'source-ao-api',
      time: nowIso,
      status: 'ONLINE',
      health: 'healthy',
      version: '2.9.0',
      environment: process.env.NODE_ENV || 'production',
      uptimeSeconds,
      timestamp: nowIso,
      activeSSEConnections: sseClients.size,
      totalApiRequests,
      totalSyncEvents,
      targetProject: 'https://comercialhmatiasps.com/source-ao/index.html',
      trends15m: throughputTracker.get15MinTrends(),
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  // Readiness probe expected by PR #327 website-lead-intake.js
  app.get('/ready', (req: Request, res: Response) => {
    const env = String(req.query.env || req.query.environment || 'production');
    res.json({
      ok: true,
      ready: true,
      service: 'source-ao-api',
      version: '2.9.0',
      environment: env,
      timestamp: new Date().toISOString(),
    });
  });

  // 60-Minute API Request Throughput & Traffic Telemetry
  app.get('/api/telemetry/throughput', (req: Request, res: Response) => {
    res.json(throughputTracker.getTelemetryData());
  });

  // Burst / Traffic Spike Simulator for Developer Console & Testing
  app.post('/api/telemetry/simulate-spike', (req: Request, res: Response) => {
    const magnitude = parseInt(req.body?.magnitude || '65', 10);
    const result = throughputTracker.simulateSpike(magnitude);
    broadcastSSE('telemetry_spike', {
      message: `Simulated traffic burst: +${magnitude} req/min detected`,
      summary: result.summary,
      trends15m: result.summary.trends15m,
    });
    res.json(result);
  });

  // ==========================================
  // SOURCE AO OFFICIAL SOURCING & RFQ ENDPOINTS
  // Matches comercialhmatiasps.com/source-ao/api-client.js & rfq.js
  // ==========================================

  // 1. Search technical materials & suppliers in Angola
  app.get('/api/search', (req: Request, res: Response) => {
    const q = (req.query.q as string) || '';
    const location = (req.query.location as string) || 'Luanda';
    const results = sourceAo.search(q, location);
    res.json(results);
  });

  // 2. Search Intelligence & query variants plan
  app.get('/api/search-intelligence', (req: Request, res: Response) => {
    const q = (req.query.q as string) || '';
    const location = (req.query.location as string) || 'Luanda';
    const neededBy = (req.query.needed_by as string) || undefined;
    const quantity = (req.query.quantity as string) || undefined;
    const result = sourceAo.searchIntelligence(q, location, { neededBy, quantity });
    res.json(result);
  });

  // 3. Procurement Mission steps & sourcing criteria
  app.get('/api/procurement-mission', (req: Request, res: Response) => {
    const q = (req.query.q as string) || '';
    const location = (req.query.location as string) || 'Luanda';
    const neededBy = (req.query.needed_by as string) || undefined;
    const quantity = (req.query.quantity as string) || undefined;
    const result = sourceAo.procurementMission(q, location, { neededBy, quantity });
    res.json(result);
  });

  // 3b. Live Google Search Grounding via gemini-4-hydrogen
  app.post('/api/search/grounding', async (req: Request, res: Response) => {
    try {
      const { query, location, serviceArea } = req.body || {};
      const result = await runAngolaSearchGrounding({ query, location, serviceArea });
      res.json(result);
    } catch (err: any) {
      const status = typeof err?.status === 'number'
        ? err.status
        : typeof err?.statusCode === 'number'
        ? err.statusCode
        : 500;
      res.status(status).json({
        ok: false,
        error: err?.message || 'Erro ao executar pesquisa Google Search Grounding.',
      });
    }
  });

  // 4. Opportunities Radar (Active RFQs & Public Tenders in Angola)
  app.get('/api/opportunities', (req: Request, res: Response) => {
    const opps = sourceAo.getOpportunities();
    res.json({
      ok: true,
      results: opps.results || opps,
      count: (opps.results || opps).length,
      opportunities: opps.results || opps,
    });
  });

  // 5. Submit Sourcing Request (RFQ) from rfq.html / rfq.js
  app.post('/api/sourcing-requests', (req: Request, res: Response) => {
    try {
      const result = sourceAo.createSourcingRequest(req.body);
      totalSyncEvents++;

      // Dispatch real-time SSE event to all connected dashboards on comercialhmatiasps.com
      broadcastSSE('new_sourcing_request', {
        id: result.request.id,
        reference: result.request.reference,
        status: result.request.status,
        timestamp: result.request.created_at,
      });

      res.status(201).json(result);
    } catch (err: any) {
      if (err.message === 'honeypot_triggered') {
        return res.status(400).json({ ok: false, error: 'honeypot' });
      }
      res.status(400).json({ ok: false, error: err.message || 'RFQ creation failed' });
    }
  });

  // 6. List Sourcing Requests (HMATIAS commercial dashboard)
  app.get('/api/sourcing-requests', (req: Request, res: Response) => {
    const requests = sourceAo.getAllRequests();
    res.json({ ok: true, count: requests.length, requests });
  });

  // 6b. Export Sourcing Requests as RFC 4180 CSV (UTF-8 BOM)
  app.get('/api/sourcing-requests/export', (req: Request, res: Response) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const all = sourceAo.getAllRequests();
    const filtered = statusFilter && statusFilter !== 'all'
      ? all.filter((r) => (r.status || '').toLowerCase() === statusFilter)
      : all;
    const esc = (v: unknown) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = [
      'Reference',
      'Status',
      'Company',
      'Contact_Name',
      'Email',
      'Phone',
      'Location',
      'Urgency',
      'Item_Summary',
      'Quantity',
      'Unit',
      'Proposals_Count',
      'Latest_Quote_Kz',
      'Created_At',
    ].join(',');
    const rows = filtered.map((r) => {
      const firstItem = r.items?.[0];
      const proposals = r.proposals || [];
      const latestQuote = proposals.length > 0 ? proposals[proposals.length - 1]?.total_kz : '';
      return [
        r.reference,
        r.status,
        r.contact?.company || '',
        r.contact?.name || '',
        r.contact?.email || '',
        r.contact?.phone || '',
        r.delivery?.location || '',
        r.delivery?.urgency || '',
        firstItem?.name || firstItem?.description || '',
        firstItem?.quantity ?? '',
        firstItem?.unit || '',
        proposals.length,
        latestQuote ?? '',
        r.created_at,
      ].map(esc).join(',');
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="source-ao-rfqs.csv"');
    res.send('\uFEFF' + [header, ...rows].join('\n'));
  });

  // 7. Track Sourcing Request (used by track.html / track.js)
  app.get('/api/sourcing-requests/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const token = (req.query.token as string) || '';
    const tracking = sourceAo.getSourcingRequestForTracking(id, token);
    if (!tracking) {
      return res.status(404).json({ ok: false, error: 'not_found' });
    }
    if (tracking.forbidden) {
      return res.status(403).json({ ok: false, error: 'invalid_token' });
    }
    res.json({ ok: true, request: tracking });
  });

  // 8. Update Sourcing Request (commercial staff proposal / state update)
  app.patch('/api/sourcing-requests/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const { status, note, proposal } = req.body || {};
    const updated = sourceAo.updateStatus(id, status, { note, proposal });
    if (!updated) {
      return res.status(404).json({ ok: false, error: 'Sourcing request not found' });
    }
    broadcastSSE('sourcing_request_updated', {
      id: updated.id,
      reference: updated.reference,
      status: updated.status,
      note,
      proposal: proposal || undefined,
      updated_at: updated.updated_at,
    });
    res.json({ ok: true, request: updated });
  });

  // 8b. Approve commercial proposal & automatically emit a Purchase Order (PO)
  app.post('/api/sourcing-requests/:id/approve-proposal', (req: Request, res: Response) => {
    const { id } = req.params;
    const { proposalIndex = 0, note } = req.body || {};
    const existing = sourceAo.getAllRequests().find((r: any) => r.id === id || r.reference === id);
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Sourcing request not found' });
    }
    const proposals = Array.isArray(existing.proposals) ? existing.proposals : [];
    const chosen = proposals[Number(proposalIndex)] || proposals[0];
    if (!chosen) {
      return res.status(400).json({ ok: false, error: 'Nenhuma proposta comercial disponível para aprovação neste pedido.' });
    }

    const po = db.addPurchaseOrder({
      rfq_reference: existing.reference,
      supplier_name: chosen.supplier_name || 'HMATIAS Supply & Parceiros Angola',
      location: existing.delivery?.location || 'Luanda',
      tracking_status: 'PO_EMITIDA',
      three_way_match_status: 'PENDENTE',
      estimated_delivery: new Date(Date.now() + 86400000 * Math.max(1, Number(chosen.lead_time_days) || 3))
        .toISOString()
        .slice(0, 10),
      total_kz: Number(chosen.total_kz) || undefined,
      items: Array.isArray(existing.items)
        ? existing.items.map((it: any) => ({
            name: it.name || it.description || 'Item aprovado',
            quantity: it.quantity || 1,
            unit: it.unit || 'unid.',
          }))
        : [],
      notes: note || `PO emitida automaticamente por aprovação da proposta de ${chosen.supplier_name} (${existing.reference}).`,
    });

    const approvalNote =
      note ||
      `Proposta de ${chosen.supplier_name} (${Number(chosen.total_kz || 0).toLocaleString('pt-PT')} Kz) aprovada. Ordem de Compra ${po.po_code} emitida.`;

    const updated = sourceAo.updateStatus(existing.id, 'awarded', { note: approvalNote });

    totalSyncEvents++;
    db.addAuditLog(
      'PROPOSAL_APPROVED_PO_ISSUED',
      undefined,
      `Proposal approved for ${existing.reference} -> PO ${po.po_code} created`,
      req.ip || '127.0.0.1'
    );

    broadcastSSE('sourcing_request_updated', {
      id: existing.id,
      reference: existing.reference,
      status: 'awarded',
      po_code: po.po_code,
      updated_at: updated?.updated_at,
    });
    broadcastSSE('purchase_order_created', {
      id: po.id,
      po_code: po.po_code,
      rfq_reference: po.rfq_reference,
      tracking_status: po.tracking_status,
      timestamp: po.created_at,
    });

    res.status(201).json({
      ok: true,
      request: updated || existing,
      purchase_order: po,
      tracking_url_path: `/api/purchase-orders/${po.po_code}?token=${po.client_token}`,
    });
  });

  // 9. Catalog & Taxonomy (includes PR #327 /api/source-ao/catalog(.json) aliases)
  const catalogHandler = (req: Request, res: Response) => {
    const catalog = sourceAo.getCatalog() as { items?: any[]; taxonomy?: any[] };
    res.json({
      ok: true,
      items: Array.isArray(catalog?.items) ? catalog.items : [],
      taxonomy: Array.isArray(catalog?.taxonomy) ? catalog.taxonomy : [],
    });
  };
  app.get('/api/catalog', catalogHandler);
  app.get('/api/source-ao/catalog', catalogHandler);
  app.get('/api/source-ao/catalog.json', catalogHandler);

  // 9b. Automation Status (consumed by source-ao/api-client.js & opportunity-radar.js)
  app.get('/api/automation/status', (req: Request, res: Response) => {
    const opps = sourceAo.getOpportunities();
    const oppList = opps.results || opps || [];
    const now = Date.now();
    res.json({
      ok: true,
      enabled: true,
      status: 'active',
      mode: 'assisted',
      service: 'source-ao-api',
      version: '2.9.0',
      opportunities_count: Array.isArray(oppList) ? oppList.length : 0,
      sources_checked: ['diario-da-republica', 'snp', 'portal-compras-ao', 'hmatias-verified'],
      last_run_at: new Date(now - 1000 * 60 * 12).toISOString(),
      next_run_at: new Date(now + 1000 * 60 * 18).toISOString(),
    });
  });

  // 9c. Public Intake Config (consumed by source-ao/rfq.js & source-ao/partner-application.js)
  app.get('/api/public-intake/config', (req: Request, res: Response) => {
    const turnstileSiteKey = process.env.TURNSTILE_SITE_KEY || '';
    res.json({
      ok: true,
      enabled: true,
      turnstileRequired: process.env.NODE_ENV === 'production' || Boolean(process.env.TURNSTILE_SECRET_KEY),
      turnstileSiteKey: turnstileSiteKey || null,
      directSubmitSupported: true,
      endpoints: {
        rfq: '/api/sourcing-requests',
        partnerApplications: '/api/partner-applications',
        websiteLeads: '/api/website-leads',
        commercialOrder: '/api/sourcing/commercial-order',
      },
    });
  });

  // 10. Verified Suppliers in Angola
  app.get('/api/suppliers', (req: Request, res: Response) => {
    res.json({ ok: true, suppliers: sourceAo.getSuppliers() });
  });

  // 10b. Partner Applications (/api/partner-applications) — matches source-ao/partner-application.js
  app.get('/api/partner-applications', (req: Request, res: Response) => {
    const limit = parseInt((req.query.limit as string) || '100', 10);
    const applications = db.getPartnerApplications(limit);
    res.json({ ok: true, count: applications.length, applications });
  });

  app.post('/api/partner-applications', (req: Request, res: Response) => {
    const body = req.body || {};

    // In partner-application.js, `website` is the real company website and `website_url` is the honeypot.
    if (body.website_url && String(body.website_url).trim() !== '') {
      return res.status(400).json({ ok: false, error: { code: 'honeypot', message: 'Submissão inválida.' } });
    }

    const consent = body.privacy_consent === true || body.consent === true || body.privacy_consent === 'true';
    if (!consent) {
      return res.status(400).json({
        ok: false,
        error: { code: 'privacy_consent_required', message: 'É necessário aceitar a Política de Privacidade.' },
      });
    }

    const companyName = String(body.company_name || '').trim();
    const registrationNumber = String(body.registration_number || '').trim();
    const email = String(body.email || '').trim();
    const whatsapp = String(body.whatsapp || body.phone || '').trim();
    const capabilities = Array.isArray(body.capabilities)
      ? body.capabilities.map((c: any) => String(c).trim()).filter(Boolean)
      : [];

    if (!registrationNumber) {
      return res.status(400).json({
        ok: false,
        error: { code: 'registration_required', message: 'O NIF ou registo comercial é obrigatório.' },
      });
    }

    if (!email && !whatsapp) {
      return res.status(400).json({
        ok: false,
        error: { code: 'contact_required', message: 'Indique um email ou WhatsApp para contacto.' },
      });
    }

    if (capabilities.length === 0) {
      return res.status(400).json({
        ok: false,
        error: { code: 'capabilities_required', message: 'Selecione pelo menos uma capacidade comercial.' },
      });
    }

    const existing = db.findPartnerByRegistration(registrationNumber);
    if (existing) {
      return res.status(200).json({
        ok: true,
        duplicate: true,
        reference: existing.reference,
        application: existing,
      });
    }

    const application = db.addPartnerApplication({
      companyName: companyName || 'Empresa Parceira',
      registrationNumber,
      partnerType: String(body.partner_type || 'supplier').trim(),
      countryCode: String(body.country_code || 'AO').trim().toUpperCase(),
      locality: body.locality ? String(body.locality).trim() : undefined,
      website: body.website ? String(body.website).trim() : undefined,
      contactName: body.contact_name ? String(body.contact_name).trim() : undefined,
      contactRole: body.contact_role ? String(body.contact_role).trim() : undefined,
      email: email || undefined,
      whatsapp: whatsapp || undefined,
      portfolioUrl: body.portfolio_url ? String(body.portfolio_url).trim() : undefined,
      note: body.note ? String(body.note).trim() : undefined,
      capabilities,
      sectors: Array.isArray(body.sectors) ? body.sectors.map((s: any) => String(s).trim()).filter(Boolean) : [],
    });

    totalSyncEvents++;
    db.addAuditLog(
      'PARTNER_APPLICATION_REGISTERED',
      undefined,
      `Partner application ${application.reference} (${application.companyName} / NIF ${application.registrationNumber})`,
      req.ip || '127.0.0.1'
    );

    broadcastSSE('new_partner_application', {
      id: application.id,
      reference: application.reference,
      companyName: application.companyName,
      partnerType: application.partnerType,
      timestamp: application.createdAt,
    });

    res.status(201).json({
      ok: true,
      duplicate: false,
      reference: application.reference,
      application,
    });
  });

  app.patch('/api/partner-applications/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const { status, note } = req.body || {};
    const allowed = new Set(['received', 'under_review', 'approved', 'rejected']);
    if (status && !allowed.has(status)) {
      return res.status(400).json({ ok: false, error: 'Estado de candidatura inválido.' });
    }
    const updated = db.updatePartnerApplication(id, {
      ...(status ? { status } : {}),
      ...(note !== undefined ? { note: String(note) } : {}),
    });
    if (!updated) {
      return res.status(404).json({ ok: false, error: 'Candidatura não encontrada.' });
    }
    broadcastSSE('partner_application_updated', {
      id: updated.id,
      reference: updated.reference,
      status: updated.status,
      updatedAt: updated.updatedAt,
    });
    res.json({ ok: true, application: updated });
  });

  app.get('/api/partner-applications/export', (req: Request, res: Response) => {
    const apps = db.getPartnerApplications();
    const esc = (v: unknown) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = ['Reference', 'Company', 'NIF', 'Partner_Type', 'Country', 'Locality', 'Status', 'Capabilities', 'Email', 'WhatsApp', 'Created_At'].join(',');
    const rows = apps.map((a) =>
      [a.reference, a.companyName, a.registrationNumber, a.partnerType, a.countryCode, a.locality || '', a.status, (a.capabilities || []).join('; '), a.email || '', a.whatsapp || '', a.createdAt].map(esc).join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="source-ao-partners.csv"');
    res.send('\uFEFF' + [header, ...rows].join('\n'));
  });

  // 10c. Purchase Orders Tracking (/api/purchase-orders/:id) — matches source-ao/track.js
  app.get('/api/purchase-orders', (req: Request, res: Response) => {
    const orders = db.getPurchaseOrders();
    res.json({ ok: true, count: orders.length, purchase_orders: orders });
  });

  app.get('/api/purchase-orders/export', (req: Request, res: Response) => {
    const orders = db.getPurchaseOrders();
    const esc = (v: unknown) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = [
      'PO_Code',
      'RFQ_Reference',
      'Supplier',
      'Location',
      'Tracking_Status',
      'Three_Way_Status',
      'PO_Amount_Kz',
      'Delivery_Note_Ref',
      'Invoice_Ref',
      'Invoice_Amount_Kz',
      'Variance_Kz',
      'Estimated_Delivery',
      'Updated_At',
    ].join(',');
    const rows = orders.map((po) => {
      const tw = po.three_way_match || {};
      return [
        po.po_code,
        po.rfq_reference || '',
        po.supplier_name,
        po.location,
        po.tracking_status,
        po.three_way_match_status,
        tw.po_amount_kz ?? po.total_kz ?? '',
        tw.delivery_note_ref || '',
        tw.invoice_ref || '',
        tw.invoice_amount_kz ?? '',
        tw.variance_kz ?? '',
        po.estimated_delivery || '',
        po.updated_at || '',
      ]
        .map(esc)
        .join(',');
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="source-ao-purchase-orders.csv"');
    res.send('\uFEFF' + [header, ...rows].join('\n'));
  });

  app.get('/api/analytics/executive', (req: Request, res: Response) => {
    const rfqs = sourceAo.getAllRequests() as any[];
    const pos = db.getPurchaseOrders();
    const partners = db.getPartnerApplications();
    const forms = db.getFormSubmissions();

    const withProposals = rfqs.filter((r) => Array.isArray(r.proposals) && r.proposals.length > 0);
    const awarded = rfqs.filter((r) => r.status === 'awarded' || r.status === 'purchased' || r.status === 'delivered' || r.status === 'completed');

    const totalQuotedKz = withProposals.reduce((sum, r) => {
      const firstProp = r.proposals[0];
      return sum + (Number(firstProp?.total_kz) || 0);
    }, 0);

    const totalPoKz = pos.reduce((sum, po) => sum + (Number(po.total_kz ?? po.three_way_match?.po_amount_kz) || 0), 0);
    const approved3WayKz = pos
      .filter((po) => po.three_way_match_status === 'APROVADO')
      .reduce((sum, po) => sum + (Number(po.total_kz ?? po.three_way_match?.po_amount_kz) || 0), 0);
    const discrepancy3WayKz = pos
      .filter((po) => po.three_way_match_status === 'DIVERGENCIA')
      .reduce((sum, po) => sum + (Number(po.total_kz ?? po.three_way_match?.po_amount_kz) || 0), 0);

    const poByStatus: Record<string, number> = {};
    pos.forEach((po) => {
      poByStatus[po.tracking_status] = (poByStatus[po.tracking_status] || 0) + 1;
    });

    const conversionToProposalPct = rfqs.length > 0 ? Math.round((withProposals.length / rfqs.length) * 100) : 0;
    const conversionToPoPct = rfqs.length > 0 ? Math.round((pos.length / rfqs.length) * 100) : 0;

    res.json({
      ok: true,
      generated_at: new Date().toISOString(),
      rfqs: {
        total: rfqs.length,
        with_proposals: withProposals.length,
        awarded: awarded.length,
        active: rfqs.length - awarded.length,
        conversion_to_proposal_pct: conversionToProposalPct,
        conversion_to_po_pct: conversionToPoPct,
      },
      financials: {
        currency: 'AOA',
        total_quoted_kz: totalQuotedKz,
        total_po_kz: totalPoKz,
        avg_po_kz: pos.length > 0 ? Math.round(totalPoKz / pos.length) : 0,
        approved_3way_kz: approved3WayKz,
        discrepancy_3way_kz: discrepancy3WayKz,
      },
      purchase_orders: {
        total: pos.length,
        delivered: pos.filter((p) => p.tracking_status === 'ENTREGUE').length,
        in_transit: pos.filter((p) => p.tracking_status === 'EM_TRANSITO' || p.tracking_status === 'DESEMBARACO').length,
        preparing: pos.filter((p) => p.tracking_status === 'PO_EMITIDA' || p.tracking_status === 'CONFIRMADA' || p.tracking_status === 'EM_PREPARACAO').length,
        pending_3way: pos.filter((p) => p.three_way_match_status === 'PENDENTE').length,
        discrepancy_3way: pos.filter((p) => p.three_way_match_status === 'DIVERGENCIA').length,
        approved_3way: pos.filter((p) => p.three_way_match_status === 'APROVADO').length,
        by_status: poByStatus,
      },
      partners: {
        total: partners.length,
        received: partners.filter((p) => p.status === 'received').length,
        under_review: partners.filter((p) => p.status === 'under_review').length,
        approved: partners.filter((p) => p.status === 'approved').length,
        rejected: partners.filter((p) => p.status === 'rejected').length,
      },
      forms: {
        total: forms.length,
        converted_to_rfq: forms.filter((f) => Boolean(f.linkedRfqId)).length,
      },
      funnel: [
        { stage: 'RFQs', count: rfqs.length },
        { stage: 'Propostas', count: withProposals.length },
        { stage: 'Adjudicadas', count: awarded.length },
        { stage: 'POs Emitidas', count: pos.length },
      ],
    });
  });

  app.post('/api/purchase-orders', (req: Request, res: Response) => {
    const body = req.body || {};
    const supplierName = String(body.supplier_name || '').trim();
    const location = String(body.location || 'Luanda').trim();
    if (!supplierName) {
      return res.status(400).json({ ok: false, error: 'supplier_name é obrigatório.' });
    }
    const po = db.addPurchaseOrder({
      rfq_reference: body.rfq_reference ? String(body.rfq_reference).trim() : undefined,
      supplier_name: supplierName,
      location,
      tracking_status: body.tracking_status || 'PO_EMITIDA',
      three_way_match_status: body.three_way_match_status,
      three_way_match: body.three_way_match,
      estimated_delivery: body.estimated_delivery ? String(body.estimated_delivery).trim() : undefined,
      total_kz: typeof body.total_kz === 'number' ? body.total_kz : undefined,
      items: Array.isArray(body.items) ? body.items : [],
      notes: body.notes ? String(body.notes).trim() : undefined,
    });
    totalSyncEvents++;
    broadcastSSE('purchase_order_created', {
      id: po.id,
      po_code: po.po_code,
      tracking_status: po.tracking_status,
      timestamp: po.created_at,
    });
    res.status(201).json({ ok: true, purchase_order: po });
  });

  app.get('/api/purchase-orders/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const token = String(req.query.token || '').trim();
    const po = db.findPurchaseOrderByIdOrCode(id);
    if (!po) {
      return res.status(404).json({ ok: false, error: 'not_found' });
    }
    if (!token || po.client_token !== token) {
      return res.status(403).json({ ok: false, error: 'invalid_token' });
    }
    const { client_token: _omit, ...publicPo } = po;
    res.json({ ok: true, purchase_order: publicPo });
  });

  app.patch('/api/purchase-orders/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const body = req.body || {};
    const updated = db.updatePurchaseOrder(id, {
      ...(body.tracking_status ? { tracking_status: body.tracking_status } : {}),
      ...(body.three_way_match_status ? { three_way_match_status: body.three_way_match_status } : {}),
      ...(body.three_way_match ? { three_way_match: body.three_way_match } : {}),
      ...(body.total_kz !== undefined ? { total_kz: Number(body.total_kz) || undefined } : {}),
      ...(body.estimated_delivery ? { estimated_delivery: body.estimated_delivery } : {}),
      ...(body.notes !== undefined ? { notes: String(body.notes) } : {}),
    });
    if (!updated) {
      return res.status(404).json({ ok: false, error: 'not_found' });
    }
    broadcastSSE('purchase_order_updated', {
      id: updated.id,
      po_code: updated.po_code,
      tracking_status: updated.tracking_status,
      three_way_match_status: updated.three_way_match_status,
      updated_at: updated.updated_at,
    });
    res.json({ ok: true, purchase_order: updated });
  });

  // 11. Commercial Order Form Submission (PEDIDO COMERCIAL from website)
  app.post('/api/sourcing/commercial-order', (req: Request, res: Response) => {
    const body = req.body || {};

    if (body.website && String(body.website).trim() !== '') {
      return res.status(400).json({ ok: false, error: 'honeypot' });
    }

    const name = String(body.nome || body.name || '').trim();
    const company = String(body.empresa || body.company || '').trim();
    const email = String(body.email || body.emailProfissional || body.professional_email || '').trim();
    const phone = String(body.telefone || body.whatsapp || body.phone || '').trim();
    const serviceArea = String(body.area_servico || body.areaServico || body.serviceArea || '').trim();
    const location = String(body.local || body.localEntrega || body.location || '').trim();
    const neededBy = String(body.prazo || body.neededBy || body.needed_by || '').trim();
    const description = String(body.descricao || body.description || body.message || '').trim();
    const consent = body.consent === true || body.autorizo === true || body.consent === 'true' || body.consent === 'on';

    if (!name || !phone || !serviceArea || !location || !description) {
      return res.status(400).json({
        ok: false,
        error: 'Preencha todos os campos obrigatórios: Nome, Telefone/WhatsApp, Área de serviço, Local da obra/entrega e Descrição do pedido.',
      });
    }

    if (!consent) {
      return res.status(400).json({
        ok: false,
        error: 'É obrigatório autorizar a HMATIAS a registar este pedido nos termos da Política de Privacidade.',
      });
    }

    if (/(iban\b|ao06\d{4}|palavra[- ]?passe|password\s*[:=]|pin\s*[:=])/i.test(description)) {
      return res.status(400).json({
        ok: false,
        error: 'Não inclua palavras-passe, dados bancários ou documentos de identificação na descrição do pedido.',
      });
    }

    const submission = db.addFormSubmission({
      formType: 'quote',
      sourcePage: String(body.sourcePage || '/pedido-comercial'),
      sourceOrigin: String(req.headers.origin || body.sourceOrigin || 'https://comercialhmatiasps.com'),
      name,
      company: company || undefined,
      email: email || undefined,
      phone,
      location,
      subject: `${serviceArea} — ${location}`,
      message: description,
      fields: {
        serviceArea,
        neededBy: neededBy || undefined,
        consent: true,
        channel: 'pedido-comercial',
      },
      status: 'converted_to_rfq',
    });

    const rfqRes = sourceAo.createSourcingRequest({
      product: `${serviceArea}: ${description.slice(0, 90)}`,
      category: serviceArea.toLowerCase().includes('manuten') ? 'facilities-maintenance' : 'industrial-supply',
      specification: description,
      location,
      needed_by: neededBy,
      urgency: neededBy.toLowerCase().includes('urgent') ? 'urgent' : 'normal',
      notes: `Área de serviço: ${serviceArea}\nDescrição: ${description}`,
      requester_name: name,
      company,
      email,
      phone,
      consent: true,
      origin: 'pedido-comercial',
      language: 'pt',
    });

    const updatedForm = db.updateFormSubmission(submission.id, {
      status: 'converted_to_rfq',
      linkedRfqId: rfqRes.request.id,
      linkedRfqReference: rfqRes.request.reference,
    });

    totalSyncEvents++;
    db.addAuditLog(
      'COMMERCIAL_ORDER_CONFIRMED',
      undefined,
      `Commercial Order ${rfqRes.request.reference} (${serviceArea}) confirmed for ${name} in ${location}`,
      req.ip || '127.0.0.1'
    );

    broadcastSSE('new_sourcing_request', {
      id: rfqRes.request.id,
      reference: rfqRes.request.reference,
      formReference: submission.reference,
      serviceArea,
      location,
      status: rfqRes.request.status,
      timestamp: rfqRes.request.created_at,
    });

    res.status(201).json({
      ok: true,
      confirmed: true,
      reference: rfqRes.request.reference,
      formReference: submission.reference,
      trackingPath: rfqRes.request.status_path,
      notice:
        'Registo confirmado. O registo não constitui cotação, confirmação de disponibilidade ou aceitação de encomenda.',
      submission: updatedForm || submission,
      request: rfqRes.request,
    });
  });

  // 12. PR #327 Website Lead Intake Compatibility (/api/website-leads/config & POST /api/website-leads)
  app.get('/api/website-leads/config', (req: Request, res: Response) => {
    const turnstileSiteKey = process.env.TURNSTILE_SITE_KEY || '';
    res.json({
      ok: true,
      enabled: true,
      turnstileRequired: Boolean(turnstileSiteKey),
      turnstileSiteKey: turnstileSiteKey || null,
      directSubmitSupported: true,
      endpoint: '/api/website-leads',
    });
  });

  app.post('/api/website-leads', (req: Request, res: Response) => {
    const body = req.body || {};

    if (body.website && String(body.website).trim() !== '') {
      return res.status(400).json({ ok: false, saved: false, error: 'honeypot' });
    }

    const kind = String(body.kind || 'contact').toLowerCase();
    const name = String(body.name || body.nome || body.client_name || '').trim();
    const company = String(body.company || body.empresa || '').trim();
    const phone = String(body.phone || body.telefone || body.contact || '').trim();
    const email = String(body.email || '').trim();
    const service = String(body.service || body.servico || body.service_type || 'Pedido comercial').trim();
    const location = String(body.location || 'Luanda').trim();
    const details = String(body.details || body.mensagem || body.notes || '').trim();
    const preferredDate = String(body.preferred_date || '').trim();
    const consent = body.consent === true || body.consent === 'true' || body.consent === 'on';

    if (!consent) {
      return res.status(400).json({
        ok: false,
        saved: false,
        error: 'É obrigatório aceitar a Política de Privacidade para registar o pedido.',
      });
    }

    if (!name || (!phone && !email)) {
      return res.status(400).json({
        ok: false,
        saved: false,
        error: 'Preencha o nome e pelo menos um telefone/WhatsApp ou e-mail.',
      });
    }

    const combinedDetails = details || `${service} (${location})`;
    if (/(iban\b|ao06\d{4}|palavra[- ]?passe|password\s*[:=]|pin\s*[:=])/i.test(combinedDetails)) {
      return res.status(400).json({
        ok: false,
        saved: false,
        error: 'Não inclua palavras-passe, dados bancários ou documentos de identificação.',
      });
    }

    const now = new Date();
    const ymd = now.toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = Math.random().toString(36).replace(/[^a-z0-9]/gi, '').toUpperCase().padEnd(8, '0').slice(0, 8);
    const hmReference = `HM-${ymd}-${suffix}`;

    const formType: 'contact' | 'quote' | 'supplier_onboarding' | 'catalog_inquiry' | 'rfq' =
      kind === 'supply' || kind === 'clean' || kind === 'business' ? 'quote' : 'contact';

    const submission = db.addFormSubmission({
      formType,
      sourcePage: String(body.attribution?.landing_path || body.sourcePage || '/contacto/'),
      sourceOrigin: String(req.headers.origin || 'https://comercialhmatiasps.com'),
      name,
      company: company || undefined,
      email: email || undefined,
      phone: phone || undefined,
      location,
      subject: `${service} — ${location}`,
      message: combinedDetails,
      fields: {
        kind,
        hmReference,
        preferredDate: preferredDate || undefined,
        attribution: body.attribution || undefined,
        nonce: body.nonce || undefined,
        consent: true,
        channel: 'website-leads-pr327',
      },
      status: 'converted_to_rfq',
    });

    const rfqRes = sourceAo.createSourcingRequest({
      product: `${service}: ${combinedDetails.slice(0, 90)}`,
      category: service.toLowerCase().includes('manuten') ? 'facilities-maintenance' : 'industrial-supply',
      specification: combinedDetails,
      location,
      needed_by: preferredDate || undefined,
      urgency: preferredDate ? 'urgent' : 'normal',
      notes: `Origem: website-leads (${kind})\nRef. Site: ${hmReference}\n${combinedDetails}`,
      requester_name: name,
      company: company || undefined,
      email: email || undefined,
      phone: phone || undefined,
      consent: true,
      origin: `website-leads:${kind}`,
      language: 'pt',
    });

    const updatedForm = db.updateFormSubmission(submission.id, {
      status: 'converted_to_rfq',
      linkedRfqId: rfqRes.request.id,
      linkedRfqReference: rfqRes.request.reference,
    });

    totalSyncEvents++;
    db.addAuditLog(
      'WEBSITE_LEAD_REGISTERED',
      undefined,
      `Lead ${hmReference} (${kind}) linked to ${rfqRes.request.reference} for ${name}`,
      req.ip || '127.0.0.1'
    );

    broadcastSSE('new_sourcing_request', {
      id: rfqRes.request.id,
      reference: rfqRes.request.reference,
      hmReference,
      formReference: submission.reference,
      kind,
      location,
      status: rfqRes.request.status,
      timestamp: rfqRes.request.created_at,
    });

    res.status(201).json({
      ok: true,
      saved: true,
      reference: hmReference,
      formReference: submission.reference,
      rfqReference: rfqRes.request.reference,
      trackingPath: rfqRes.request.status_path,
      submission: updatedForm || submission,
      request: rfqRes.request,
    });
  });

  // ==========================================
  // WEBSITE FORMS INGESTION & CONVERSION (/api/forms/*)
  // Captures contact, quote, supplier onboarding & catalog inquiry forms
  // ==========================================
  app.post('/api/forms/submit', (req: Request, res: Response) => {
    const body = req.body || {};

    // Honeypot anti-spam check
    if (body.website && String(body.website).trim() !== '') {
      return res.status(400).json({ ok: false, error: 'honeypot' });
    }

    const allowedTypes = new Set(['contact', 'quote', 'supplier_onboarding', 'catalog_inquiry', 'rfq']);
    const rawType = String(body.formType || body.form_type || body.type || 'contact').toLowerCase();
    const formType = (allowedTypes.has(rawType) ? rawType : 'contact') as
      | 'contact'
      | 'quote'
      | 'supplier_onboarding'
      | 'catalog_inquiry'
      | 'rfq';

    const name = String(body.name || body.fullName || body.requester_name || body.contact?.name || '').trim();
    const email = String(body.email || body.contact?.email || '').trim();
    const phone = String(body.phone || body.whatsapp || body.requester_contact || body.contact?.phone || '').trim();
    const message = String(body.message || body.notes || body.requirement_text || body.description || '').trim();

    if (!name && !email && !phone && !message) {
      return res.status(400).json({
        ok: false,
        error: 'É necessário fornecer pelo menos o nome, contacto ou mensagem do formulário.',
      });
    }

    const submission = db.addFormSubmission({
      formType,
      sourcePage: String(body.sourcePage || body.source_page || body.page || '/source-ao/index.html'),
      sourceOrigin: String(req.headers.origin || body.sourceOrigin || 'https://comercialhmatiasps.com'),
      name: name || 'Visitante Portal',
      company: body.company || body.organization || undefined,
      email: email || undefined,
      phone: phone || undefined,
      location: String(body.location || body.province || body.delivery_location || 'Luanda'),
      subject: body.subject || body.topic || undefined,
      message: message || body.subject || 'Submissão de formulário comercial do website',
      fields: body.fields && typeof body.fields === 'object' ? body.fields : body,
      status: 'new',
    });

    totalSyncEvents++;
    db.addAuditLog(
      'FORM_SUBMITTED',
      undefined,
      `Form '${submission.formType}' (${submission.reference}) submitted by ${submission.name}`,
      req.ip || '127.0.0.1'
    );

    let convertedRfq: any = null;
    if (body.autoCreateRfq === true || formType === 'rfq') {
      try {
        const rfqRes = sourceAo.createSourcingRequest({
          product: submission.subject || submission.message,
          location: submission.location,
          urgency: body.urgency || 'normal',
          notes: submission.message,
          requester_name: submission.name,
          company: submission.company,
          email: submission.email,
          phone: submission.phone,
          origin: `form:${submission.formType}`,
          language: body.language || 'pt',
        });
        convertedRfq = rfqRes.request;
        db.updateFormSubmission(submission.id, {
          status: 'converted_to_rfq',
          linkedRfqId: convertedRfq.id,
          linkedRfqReference: convertedRfq.reference,
        });
      } catch (e) {
        console.warn('Auto RFQ conversion skipped:', e);
      }
    }

    const latestRecord = db.findFormSubmissionById(submission.id) || submission;
    broadcastSSE('new_form_submission', {
      id: latestRecord.id,
      reference: latestRecord.reference,
      formType: latestRecord.formType,
      name: latestRecord.name,
      linkedRfqReference: latestRecord.linkedRfqReference,
      timestamp: latestRecord.createdAt,
    });

    res.status(201).json({
      ok: true,
      submission: latestRecord,
      rfq: convertedRfq,
    });
  });

  app.get('/api/forms/submissions', (req: Request, res: Response) => {
    const limit = parseInt((req.query.limit as string) || '100', 10);
    const formType = (req.query.formType as string) || undefined;
    const submissions = db.getFormSubmissions(limit, formType);
    res.json({
      ok: true,
      count: submissions.length,
      submissions,
    });
  });

  app.get('/api/forms/submissions/export', (req: Request, res: Response) => {
    const limit = parseInt((req.query.limit as string) || '300', 10);
    const formType = (req.query.formType as string) || undefined;
    const submissions = db.getFormSubmissions(limit, formType);
    const csvData = db.formatFormSubmissionsCSV(submissions);
    const filename = `source_ao_form_submissions_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('\uFEFF' + csvData);
  });

  app.patch('/api/forms/submissions/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const { status, subject, message } = req.body || {};
    const updated = db.updateFormSubmission(id, {
      ...(status ? { status } : {}),
      ...(subject ? { subject } : {}),
      ...(message ? { message } : {}),
    });
    if (!updated) {
      return res.status(404).json({ ok: false, error: 'Submissão de formulário não encontrada' });
    }
    res.json({ ok: true, submission: updated });
  });

  app.post('/api/forms/submissions/:id/convert-to-rfq', (req: Request, res: Response) => {
    const { id } = req.params;
    const form = db.findFormSubmissionById(id);
    if (!form) {
      return res.status(404).json({ ok: false, error: 'Submissão de formulário não encontrada' });
    }

    if (form.linkedRfqId) {
      return res.json({
        ok: true,
        alreadyConverted: true,
        submission: form,
        rfq: { id: form.linkedRfqId, reference: form.linkedRfqReference },
      });
    }

    const rfqRes = sourceAo.createSourcingRequest({
      product: form.subject || form.message.slice(0, 90) || 'Pedido via Formulário Web',
      location: form.location || 'Luanda',
      urgency: (form.fields && form.fields.urgency) || 'normal',
      notes: form.message,
      requester_name: form.name,
      company: form.company,
      email: form.email,
      phone: form.phone,
      origin: `form:${form.formType}`,
      language: 'pt',
    });

    const updated = db.updateFormSubmission(form.id, {
      status: 'converted_to_rfq',
      linkedRfqId: rfqRes.request.id,
      linkedRfqReference: rfqRes.request.reference,
    });

    totalSyncEvents++;
    broadcastSSE('new_sourcing_request', {
      id: rfqRes.request.id,
      reference: rfqRes.request.reference,
      status: rfqRes.request.status,
      sourceFormReference: form.reference,
      timestamp: rfqRes.request.created_at,
    });

    res.status(201).json({
      ok: true,
      submission: updated,
      rfq: rfqRes.request,
    });
  });

  // ==========================================
  // GITHUB PUBLIC PR #327 RUNTIME BRIDGE & INSPECTOR
  // Safely inspects public GitHub repositories & PR #327 files
  // ==========================================
  const parseGithubRepoAndPr = (repoInput: string, prInput?: string | number) => {
    const trimmed = String(repoInput || '').trim();
    let owner = '';
    let repo = '';
    let pr = typeof prInput === 'number' ? prInput : parseInt(String(prInput || '327'), 10);
    if (isNaN(pr) || pr <= 0) pr = 327;

    // Support full URL: https://github.com/owner/repo or https://github.com/owner/repo/pull/327
    const urlMatch = trimmed.match(/^https?:\/\/github\.com\/([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)(?:\/pull\/(\d+))?/i);
    if (urlMatch) {
      owner = urlMatch[1];
      repo = urlMatch[2].replace(/\.git$/i, '');
      if (urlMatch[3]) pr = parseInt(urlMatch[3], 10);
    } else {
      const slugMatch = trimmed.match(/^([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)$/);
      if (slugMatch) {
        owner = slugMatch[1];
        repo = slugMatch[2].replace(/\.git$/i, '');
      }
    }

    if (!owner || !repo) {
      return null;
    }
    return { owner, repo, pr, slug: `${owner}/${repo}` };
  };

  app.get('/api/github/config', (req: Request, res: Response) => {
    res.json({ ok: true, config: db.getGithubConfig() });
  });

  app.post('/api/github/config', (req: Request, res: Response) => {
    const { repo, prNumber } = req.body || {};
    const parsed = parseGithubRepoAndPr(repo, prNumber);
    if (!parsed) {
      return res.status(400).json({
        ok: false,
        error: 'Formato inválido. Indique owner/repositorio ou o URL completo do GitHub (ex.: owner/site-source-ao).',
      });
    }
    const saved = db.setGithubConfig(parsed.slug, parsed.pr);
    res.json({ ok: true, config: saved });
  });

  app.get('/api/github/pr', async (req: Request, res: Response) => {
    const savedConfig = db.getGithubConfig();
    const repoParam = (req.query.repo as string) || savedConfig.repo;
    const prParam = (req.query.pr as string) || String(savedConfig.prNumber || 327);

    const parsed = parseGithubRepoAndPr(repoParam, prParam);
    if (!parsed) {
      return res.status(400).json({
        ok: false,
        error: 'Indique um repositório público válido no GitHub (ex.: owner/repo ou https://github.com/owner/repo/pull/327).',
      });
    }

    const ghHeaders: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Source-AO-Gateway/2.9.0',
      'X-GitHub-Api-Version': '2022-11-28',
    };

    try {
      const prRes = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/pulls/${parsed.pr}`, { headers: ghHeaders });

      if (!prRes.ok) {
        const errBody = await prRes.json().catch(() => ({}));
        const reason =
          prRes.status === 404
            ? `Repositório '${parsed.slug}' ou PR #${parsed.pr} não encontrado (verifique se o repositório é público).`
            : prRes.status === 403
            ? 'Limite da API pública do GitHub atingido temporariamente. Tente novamente em alguns minutos.'
            : errBody.message || `Erro GitHub HTTP ${prRes.status}`;
        return res.status(prRes.status).json({ ok: false, error: reason, repo: parsed.slug, pr: parsed.pr });
      }

      const prData = await prRes.json();
      const totalChanged = typeof prData.changed_files === 'number' ? prData.changed_files : 100;
      const totalPages = Math.min(3, Math.max(1, Math.ceil(totalChanged / 100)));
      const filePagePromises = Array.from({ length: totalPages }, (_, idx) =>
        fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/pulls/${parsed.pr}/files?per_page=100&page=${idx + 1}`, {
          headers: ghHeaders,
        }).then((r) => (r.ok ? r.json() : []))
      );
      const pagesData = await Promise.all(filePagePromises);
      const filesData = pagesData.flat().filter(Boolean);

      db.setGithubConfig(parsed.slug, parsed.pr);

      const files = filesData.map((f: any) => {
        const filename = String(f.filename || '');
        const lower = filename.toLowerCase();
        let area = 'other';
        if (lower.includes('runtime-config')) area = 'runtime_config';
        else if (lower.includes('website-lead')) area = 'website_leads';
        else if (lower.includes('rfq') || lower.includes('sourcing-request')) area = 'rfq';
        else if (lower.includes('search') || lower.includes('api-client') || lower.includes('data-engine') || lower.includes('verified-results')) area = 'source_ao_search';
        else if (lower.includes('contactform') || lower.includes('contacto') || lower.includes('form') || lower.includes('site.ts')) area = 'forms_or_html';
        else if (lower.includes('track')) area = 'tracking';

        const patch = String(f.patch || '');
        const hasLegacyWorker = /workers\.dev/i.test(patch);
        const touchesApiPath = /\/api\/(search|sourcing-requests|forms|website-leads|opportunities)/i.test(patch);

        return {
          filename,
          status: f.status,
          additions: f.additions,
          deletions: f.deletions,
          changes: f.changes,
          area,
          hasLegacyWorker,
          touchesApiPath,
          patch: patch.slice(0, 6000),
          raw_url: f.raw_url,
          blob_url: f.blob_url,
        };
      });

      const areasTouched = Array.from(new Set(files.map((f: any) => f.area)));
      const hasRuntimeConfig = files.some((f: any) => f.area === 'runtime_config');
      const hasWebsiteLeads = files.some((f: any) => f.area === 'website_leads');
      const hasRfqFiles = files.some((f: any) => f.area === 'rfq');
      const hasSearchFiles = files.some((f: any) => f.area === 'source_ao_search');
      const hasFormFiles = files.some((f: any) => f.area === 'forms_or_html');
      const legacyWorkerDetected = files.some((f: any) => f.hasLegacyWorker);
      const hasPreviewGuard = files.some((f: any) => /isPreview|isPublicProductionBuild|data-preview/i.test(f.patch || ''));
      const hasStagingHostBug = files.some((f: any) => /stagingPreviewHost\s*=\s*['"]https:\/\//i.test(f.patch || ''));

      const devHost = `${req.protocol}://${req.get('host')}`;
      const diagnostics = [
        {
          id: 'runtime_bridge',
          label: 'source-ao/runtime-config.js (Worker Fixo)',
          status: hasRuntimeConfig || legacyWorkerDetected ? 'warning' : 'info',
          message:
            `No PR #${parsed.pr}, runtime-config.js aponta para workers.dev. Substitua apiBase por '${devHost}' para ligar Source AO e formulários a este backend.`,
        },
        {
          id: 'website_leads_protocol',
          label: 'website-lead-intake.js (/ready & /api/website-leads)',
          status: hasStagingHostBug ? 'warning' : hasWebsiteLeads ? 'ok' : 'info',
          message: hasStagingHostBug
            ? "Detetado erro em website-lead-intake.js: stagingPreviewHost inclui 'https://' na comparação com location.hostname e exige Turnstile/source-ao-api-staging.*. Este servidor já expõe /ready e POST /api/website-leads."
            : 'Este backend suporta /ready, /api/website-leads/config e POST /api/website-leads (HM-YYYYMMDD-XXXXXXXX) + /api/sourcing/commercial-order.',
        },
        {
          id: 'astro_preview_guard',
          label: 'ContactForm.astro (Modo Pré-visualização)',
          status: hasPreviewGuard ? 'warning' : 'info',
          message: hasPreviewGuard
            ? "ContactForm.astro força data-preview='true' quando PUBLIC_INDEXING_ENABLED!='true', bloqueando o envio com 'Ambiente de pré-visualização'."
            : 'Verifique se data-preview="false" está ativo no build Astro para permitir submissões reais.',
        },
        {
          id: 'rfq_compatibility',
          label: 'Smart RFQ & /api/sourcing-requests',
          status: hasRfqFiles ? 'ok' : 'info',
          message: hasRfqFiles
            ? 'Este backend aceita payloads aninhados e planos em /api/sourcing-requests. Nota: smart-rfq.js no Astro ainda guarda apenas no browser até ligar ao endpoint.'
            : 'Endpoint /api/sourcing-requests ativo para pedidos de cotação estruturados.',
        },
      ];

      res.json({
        ok: true,
        repo: parsed.slug,
        pr: {
          number: prData.number,
          title: prData.title,
          state: prData.state,
          merged: !!prData.merged,
          mergeable_state: prData.mergeable_state,
          html_url: prData.html_url,
          body: (prData.body || '').slice(0, 2000),
          user: prData.user?.login,
          head: {
            ref: prData.head?.ref,
            sha: prData.head?.sha,
            repo: prData.head?.repo?.full_name || parsed.slug,
          },
          base: {
            ref: prData.base?.ref,
            sha: prData.base?.sha,
          },
          changed_files: prData.changed_files,
          additions: prData.additions,
          deletions: prData.deletions,
          created_at: prData.created_at,
          updated_at: prData.updated_at,
        },
        files,
        areasTouched,
        hasSearchFiles,
        diagnostics,
        devApiBase: devHost,
      });
    } catch (err: any) {
      res.status(502).json({
        ok: false,
        error: `Falha de ligação à API pública do GitHub: ${err.message || 'Network error'}`,
      });
    }
  });

  app.get('/api/github/file', async (req: Request, res: Response) => {
    const savedConfig = db.getGithubConfig();
    const repoParam = (req.query.repo as string) || savedConfig.repo;
    const ref = String(req.query.ref || 'main').trim();
    const filePath = String(req.query.path || '').trim().replace(/^\/+/, '');

    const parsed = parseGithubRepoAndPr(repoParam, savedConfig.prNumber);
    if (!parsed) {
      return res.status(400).json({ ok: false, error: 'Repositório inválido.' });
    }
    if (!filePath || filePath.includes('..') || !/^[a-zA-Z0-9._\/-]+$/.test(filePath)) {
      return res.status(400).json({ ok: false, error: 'Caminho de ficheiro inválido.' });
    }
    if (!/^[a-zA-Z0-9._\/-]+$/.test(ref) || ref.includes('..')) {
      return res.status(400).json({ ok: false, error: 'Branch/SHA inválido.' });
    }

    try {
      const rawUrl = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${encodeURIComponent(ref)}/${filePath}`;
      const ghRes = await fetch(rawUrl, {
        headers: { 'User-Agent': 'Source-AO-Gateway/2.9.0' },
      });
      if (!ghRes.ok) {
        return res.status(ghRes.status).json({
          ok: false,
          error: `Não foi possível ler '${filePath}' na ref '${ref}' (HTTP ${ghRes.status}).`,
        });
      }
      const content = await ghRes.text();
      const checks = {
        usesRuntimeConfig: /SOURCE_AO_RUNTIME|apiBase/i.test(content),
        usesWorkersDev: /workers\.dev/i.test(content),
        callsSearch: /\/api\/search\b/.test(content),
        callsSearchIntelligence: /\/api\/search-intelligence\b/.test(content),
        callsRfq: /\/api\/sourcing-requests\b/.test(content),
        callsForms: /\/api\/forms\/submit\b/.test(content),
      };
      res.json({
        ok: true,
        repo: parsed.slug,
        ref,
        path: filePath,
        size: content.length,
        checks,
        content: content.slice(0, 60000),
      });
    } catch (err: any) {
      res.status(502).json({ ok: false, error: err.message || 'Erro ao ler ficheiro do GitHub' });
    }
  });

  app.get('/api/info', (req: Request, res: Response) => {
    res.json({
      name: 'Source AO Enterprise API',
      version: '2.9.0',
      description: 'Backend platform for Source AO web & commercial portal integration',
      integrationUrl: 'https://comercialhmatiasps.com/source-ao/index.html',
      corsAllowed: db.getAllowedOrigins(),
      gameState: db.getGameState(),
      sdkUrl: `${req.protocol}://${req.get('host')}/source-ao-sdk.js`,
      stats: {
        registeredUsers: db.getUsers().length,
        totalCharacters: db.getCharacters().length,
        totalSyncRecords: db.getSnapshot().syncRecords.length,
        totalSyncHistory: db.getSyncHistory(250).length,
        totalFormSubmissions: db.getFormSubmissions(300).length,
        totalSourcingRequests: sourceAo.getAllRequests().length,
        currentRevision: db.getSnapshot().currentRevision,
      },
      endpoints: {
        sourcing: [
          'GET /api/search',
          'GET /api/search-intelligence',
          'POST /api/search/grounding',
          'GET /api/procurement-mission',
          'GET /api/opportunities',
          'GET /api/automation/status',
          'GET /api/catalog',
          'GET /api/source-ao/catalog',
          'GET /api/source-ao/catalog.json',
          'GET /api/suppliers',
          'POST /api/sourcing/commercial-order',
          'POST /api/sourcing-requests',
          'GET /api/sourcing-requests',
          'GET /api/sourcing-requests/export',
          'GET /api/sourcing-requests/:id',
          'PATCH /api/sourcing-requests/:id',
          'POST /api/sourcing-requests/:id/approve-proposal',
          'GET /api/purchase-orders',
          'GET /api/purchase-orders/export',
          'POST /api/purchase-orders',
          'GET /api/purchase-orders/:id',
          'PATCH /api/purchase-orders/:id',
          'GET /api/analytics/executive',
          'GET /source-ao/smart-rfq.js',
        ],
        forms: [
          'GET /api/public-intake/config',
          'POST /api/sourcing/commercial-order',
          'POST /api/website-leads',
          'GET /api/website-leads/config',
          'POST /api/partner-applications',
          'GET /api/partner-applications',
          'GET /api/partner-applications/export',
          'PATCH /api/partner-applications/:id',
          'POST /api/forms/submit',
          'GET /api/forms/submissions',
          'GET /api/forms/submissions/export',
          'PATCH /api/forms/submissions/:id',
          'POST /api/forms/submissions/:id/convert-to-rfq',
        ],
        github: [
          'GET /api/github/config',
          'POST /api/github/config',
          'GET /api/github/pr',
          'GET /api/github/file',
        ],
        auth: ['POST /api/auth/register', 'POST /api/auth/login', 'GET /api/auth/me', 'GET /api/auth/keys', 'POST /api/auth/keys'],
        sync: ['POST /api/sync/push', 'GET /api/sync/pull', 'GET /api/sync/snapshot/:collection', 'GET /api/sync/status', 'GET /api/sync/history', 'GET /api/sync/history/export'],
        telemetry: ['GET /ready', 'GET /api/health', 'GET /api/telemetry/throughput', 'POST /api/telemetry/simulate-spike'],
        realtime: ['GET /api/realtime/stream', 'POST /api/realtime/broadcast', 'GET /api/realtime/clients'],
        database: ['GET /api/db/stats', 'GET /api/db/query', 'POST /api/db/reset', 'POST /api/db/records', 'GET /api/db/export'],
        game: ['GET /api/game/characters', 'POST /api/game/characters', 'GET /api/game/state', 'PATCH /api/game/state'],
      }
    });
  });

  // --- AUTHENTICATION ---
  app.post('/api/auth/register', (_req: Request, res: Response) => {
    return res.status(410).json({ error: 'Registration is disabled. Use the approved administrator provisioning process.' });
  });
  app.post('/api/auth/bootstrap-admin', (req: Request, res: Response) => {
    const expectedSecret = process.env.SOURCE_AO_BOOTSTRAP_SECRET || '';
    const suppliedSecret = req.get('x-source-ao-bootstrap') || '';
    if (expectedSecret.length < 32) return res.status(503).json({ error: 'Administrator bootstrap is not configured on this server.' });
    if (!constantTimeEqual(suppliedSecret, expectedSecret)) return res.status(401).json({ error: 'Invalid bootstrap authorization.' });
    if (db.getUsers().some((candidate) => candidate.role === 'admin' && candidate.passwordHash.startsWith('scrypt' + '$'))) {
      return res.status(409).json({ error: 'Administrator credentials have already been initialized.' });
    }
    const identifier = String(req.body?.identifier || '').trim();
    const password = String(req.body?.password || '');
    const user = db.findUserByUsernameOrEmail(identifier);
    if (!user || user.role !== 'admin') return res.status(404).json({ error: 'Administrator account not found.' });
    if (password.length < 12 || password.length > 256) return res.status(400).json({ error: 'Password must contain between 12 and 256 characters.' });
    const saved = db.updateUserPasswordHash(user.id, hashPassword(password));
    if (!saved) return res.status(500).json({ error: 'Could not initialize administrator credentials.' });
    return res.status(201).json({ success: true, message: 'Administrator credentials initialized. You may now sign in.' });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const identifier = String(req.body?.identifier || req.body?.username || req.body?.email || '').trim();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const user = identifier ? db.findUserByUsernameOrEmail(identifier) : undefined;
    const validPassword = verifyPassword(password, user?.passwordHash || '');
    if (!user || !validPassword || user.role !== 'admin') {
      if (user) db.addAuditLog('AUTH_LOGIN_FAILED', user.id, 'Rejected invalid or unauthorized login attempt.', req.ip || '127.0.0.1');
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    const rawToken = createSessionToken();
    await sessions.set(`sourceao:session:${hashSessionToken(rawToken)}`, { userId: user.id, expiresAt: Date.now() + SESSION_TTL_MS }, SESSION_TTL_SECONDS);
    db.updateUserLastLogin(user.id);
    db.addAuditLog('AUTH_LOGIN_SUCCESS', user.id, 'Administrator authenticated with opaque server-side session.', req.ip || '127.0.0.1');
    res.cookie(SESSION_COOKIE, rawToken, {
      httpOnly: true,
      secure: secureCookies,
      sameSite: 'strict',
      path: '/',
      maxAge: SESSION_TTL_MS,
    });
    return res.json({
      success: true,
      message: 'Authentication successful',
      user: { id: user.id, username: user.username, email: user.email, role: user.role, displayName: user.displayName, avatarUrl: user.avatarUrl, createdAt: user.createdAt, lastLoginAt: user.lastLoginAt },
    });
  });

  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    const rawToken = parseCookie(req.headers.cookie, SESSION_COOKIE);
    if (rawToken) await sessions.delete(`sourceao:session:${hashSessionToken(rawToken)}`);
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: secureCookies, sameSite: 'strict', path: '/' });
    return res.json({ success: true });
  });
  app.get('/api/auth/me', (req: Request, res: Response) => {
    const user = (req as Request & { sourceAoUser?: any }).sourceAoUser;
    if (!user) return res.json({ authenticated: false });
    return res.json({
      authenticated: true,
      authType: 'http_only_session',
      user: { id: user.id, username: user.username, email: user.email, role: user.role, displayName: user.displayName, avatarUrl: user.avatarUrl, createdAt: user.createdAt, lastLoginAt: user.lastLoginAt },
    });
  });
  app.get('/api/auth/keys', (req: Request, res: Response) => {
    const keys = db.getApiKeys().map(({ key, ...metadata }) => metadata);
    return res.json({ keys });
  });

  app.post('/api/auth/keys', (_req: Request, res: Response) => {
    return res.status(410).json({ error: 'API key issuance is disabled until hashed, scoped API credentials are implemented.' });
  });

  app.delete('/api/auth/keys/:id', (req: Request, res: Response) => {
    const deleted = db.deleteApiKey(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'API key not found.' });
    return res.json({ success: true, message: 'API key revoked.' });
  });
  // --- DATA SYNCHRONIZATION ---
  app.post('/api/sync/push', (req: Request, res: Response) => {
    const { collection, items, conflictResolution = 'merge', clientTimestamp } = req.body;
    if (!collection) {
      return res.status(400).json({ error: 'Missing collection name' });
    }

    const { user, apiKey } = authenticateRequest(req);
    const userId = user?.id;
    if (!userId) return res.status(401).json({ error: 'Authenticated actor context is required.' });

    const itemsToProcess = Array.isArray(items) ? items : [items];
    const results: any[] = [];
    let conflictsResolvedCount = 0;

    for (const item of itemsToProcess) {
      if (!item) continue;
      const { record, conflictResolved } = db.pushSyncItem({
        id: item.id,
        collection,
        userId, 
        data: item.data !== undefined ? item.data : item,
        isDeleted: item.isDeleted || false,
        conflictResolution,
      });
      if (conflictResolved) conflictsResolvedCount++;
      results.push(record);
    }

    totalSyncEvents++;
    const currentRevision = db.getSnapshot().currentRevision;

    // Dispatch real-time SSE event to notify all connected clients on comercialhmatiasps.com
    broadcastSSE('data_synced', {
      collection,
      recordsCount: results.length,
      revision: currentRevision,
      syncedByUserId: userId,
      timestamp: new Date().toISOString(),
    });

    db.addAuditLog(
      'SYNC_PUSH',
      userId,
      `Pushed ${results.length} items to '${collection}' (Revision: ${currentRevision})`,
      req.ip || '127.0.0.1'
    );

    db.addSyncHistory({
      revision: currentRevision,
      collection,
      action: conflictResolution === 'merge' ? 'PUSH_MERGE' : conflictResolution === 'client_wins' ? 'CLIENT_WINS' : 'SERVER_WINS',
      userId,
      itemsCount: results.length,
      conflictResolution,
      status: conflictsResolvedCount > 0 ? 'CONFLICT_RESOLVED' : 'SUCCESS',
      details: `Pushed ${results.length} item(s) to '${collection}' (${conflictResolution} strategy, ${conflictsResolvedCount} resolved)`,
    });

    res.json({
      success: true,
      collection,
      syncedCount: results.length,
      conflictsResolvedCount,
      newRevision: currentRevision,
      serverTimestamp: new Date().toISOString(),
      clientTimestamp,
      results,
    });
  });

  app.get('/api/sync/pull', (req: Request, res: Response) => {
    const collection = req.query.collection as string | undefined;
    const sinceRevision = parseInt((req.query.sinceRevision as string) || '0', 10);
    const userId = (req.query.userId as string) || undefined;

    const records = db.getSyncRecords(collection, userId, sinceRevision);
    const snapshot = db.getSnapshot();

    res.json({
      success: true,
      collection: collection || 'ALL',
      sinceRevision,
      latestRevision: snapshot.currentRevision,
      serverTimestamp: new Date().toISOString(),
      items: records,
      hasMore: false,
    });
  });

  app.get('/api/sync/snapshot/:collection', (req: Request, res: Response) => {
    const { collection } = req.params;
    const records = db.getSyncRecords(collection, undefined, 0).filter((r) => !r.isDeleted);
    res.json({
      collection,
      count: records.length,
      latestRevision: db.getSnapshot().currentRevision,
      data: records,
    });
  });

  app.get('/api/sync/status', (req: Request, res: Response) => {
    const snapshot = db.getSnapshot();
    const collectionsCount: Record<string, number> = {};
    snapshot.syncRecords.forEach((r) => {
      collectionsCount[r.collection] = (collectionsCount[r.collection] || 0) + 1;
    });

    res.json({
      status: 'HEALTHY',
      currentRevision: snapshot.currentRevision,
      totalSyncRecords: snapshot.syncRecords.length,
      collections: collectionsCount,
      totalSyncEvents,
      lastSyncTimestamp: snapshot.syncRecords.length > 0
        ? snapshot.syncRecords[snapshot.syncRecords.length - 1].updatedAt
        : new Date().toISOString(),
    });
  });

  app.delete('/api/sync/item/:collection/:id', (req: Request, res: Response) => {
    const { id, collection } = req.params;
    const success = db.deleteSyncItem(id);
    if (!success) {
      return res.status(404).json({ error: 'Item not found' });
    }
    broadcastSSE('data_deleted', { collection, id, revision: db.getSnapshot().currentRevision });
    res.json({ success: true, message: 'Item soft-deleted in sync store' });
  });

  // Recent Synchronization History (JSON & CSV Export)
  app.get('/api/sync/history', (req: Request, res: Response) => {
    const limit = parseInt((req.query.limit as string) || '100', 10);
    const collection = (req.query.collection as string) || undefined;
    const format = (req.query.format as string) || (req.headers.accept?.includes('text/csv') ? 'csv' : 'json');

    const history = db.getSyncHistory(limit, collection);

    if (format === 'csv') {
      const csvData = db.formatSyncHistoryCSV(history);
      const filename = `source_ao_sync_history_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send('\uFEFF' + csvData);
    }

    res.json({
      ok: true,
      count: history.length,
      latestRevision: db.getSnapshot().currentRevision,
      history,
    });
  });

  // Dedicated CSV Export endpoint for reporting & automated data pipelines
  app.get(['/api/sync/history/export', '/api/sync/export-csv'], (req: Request, res: Response) => {
    const limit = parseInt((req.query.limit as string) || '200', 10);
    const collection = (req.query.collection as string) || undefined;
    const history = db.getSyncHistory(limit, collection);
    const csvData = db.formatSyncHistoryCSV(history);
    const filename = `source_ao_sync_history_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('\uFEFF' + csvData);
  });

  // --- REAL-TIME UPDATES (SSE) ---
  app.get('/api/realtime/stream', (req: Request, res: Response) => {
    // SSE Headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const clientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.ip || '127.0.0.1';
    const origin = (req.headers['origin'] as string) || (req.query.clientOrigin as string) || 'comercialhmatiasps.com';
    const channel = (req.query.channel as string) || 'global';
    const token = req.query.token as string;

    const sseClient: SSEClient = {
      id: clientId,
      res,
      ip: clientIp,
      origin,
      channel,
      userId: token ? 'authenticated_user' : undefined,
      connectedAt: new Date().toISOString(),
    };

    sseClients.set(clientId, sseClient);

    // Initial greeting packet
    const welcomePacket = JSON.stringify({
      event: 'connected',
      data: {
        clientId,
        message: 'Connected to Source AO Real-Time Event Stream',
        serverTime: new Date().toISOString(),
        currentRevision: db.getSnapshot().currentRevision,
        gameState: db.getGameState(),
        channel,
      },
    });
    res.write(`event: message\ndata: ${welcomePacket}\n\n`);

    // Notify other clients about new listener
    broadcastSSE('client_joined', {
      clientId,
      totalConnected: sseClients.size,
      origin,
    });

    // Cleanup on disconnect
    req.on('close', () => {
      sseClients.delete(clientId);
      broadcastSSE('client_left', {
        clientId,
        totalConnected: sseClients.size,
      });
    });
  });

  app.post('/api/realtime/broadcast', (req: Request, res: Response) => {
    const { message, payload, channel = 'global', eventType = 'broadcast_message' } = req.body;
    if (!message && !payload) {
      return res.status(400).json({ error: 'Message or payload is required' });
    }

    const eventPayload = {
      message: message || 'Source AO Global Broadcast',
      data: payload || {},
      channel,
      timestamp: new Date().toISOString(),
    };

    broadcastSSE(eventType, eventPayload, channel);
    db.addAuditLog('REALTIME_BROADCAST', undefined, `Broadcasted event '${eventType}' on channel '${channel}'`, req.ip || '127.0.0.1');

    res.json({
      success: true,
      deliveredToClients: sseClients.size,
      event: eventType,
      channel,
      data: eventPayload,
    });
  });

  app.get('/api/realtime/clients', (req: Request, res: Response) => {
    const clientsList = Array.from(sseClients.values()).map((c) => ({
      id: c.id,
      ip: c.ip,
      origin: c.origin,
      channel: c.channel,
      connectedAt: c.connectedAt,
    }));

    res.json({
      totalConnected: sseClients.size,
      clients: clientsList,
    });
  });

  // --- GAME & SOURCE AO DOMAIN ENDPOINTS ---
  app.get('/api/game/characters', (req: Request, res: Response) => {
    const userId = req.query.userId as string | undefined;
    const characters = db.getCharacters(userId);
    res.json({ characters });
  });

  app.post('/api/game/characters', (req: Request, res: Response) => {
    const { id, userId, name, characterClass, level, experience, gold, health, mana, energy, position, inventory } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Character name is required' });
    }

    const char = db.upsertCharacter({
      id,
      userId: userId || 'usr_matias_admin_01',
      name,
      characterClass,
      level,
      experience,
      gold,
      health,
      mana,
      energy,
      position,
      inventory,
    });

    broadcastSSE('character_updated', { character: char });

    res.json({
      success: true,
      character: char,
    });
  });

  app.get('/api/game/state', (req: Request, res: Response) => {
    res.json(db.getGameState());
  });

  app.patch('/api/game/state', (req: Request, res: Response) => {
    const updated = db.updateGameState(req.body);
    broadcastSSE('world_event', { gameState: updated });
    res.json({ success: true, gameState: updated });
  });

  // --- DATABASE STUDIO & QUERY RUNNER ---
  app.get('/api/db/stats', (req: Request, res: Response) => {
    const snap = db.getSnapshot();
    res.json({
      currentRevision: snap.currentRevision,
      usersCount: snap.users.length,
      charactersCount: snap.characters.length,
      syncRecordsCount: snap.syncRecords.length,
      apiKeysCount: snap.apiKeys.length,
      auditLogsCount: snap.auditLogs.length,
      allowedOrigins: snap.allowedOrigins,
      databaseSizeBytes: JSON.stringify(snap).length,
    });
  });

  app.get('/api/db/query', (req: Request, res: Response) => {
    const collection = (req.query.collection as string) || 'users';
    const snap = db.getSnapshot();
    let records: any[] = [];

    switch (collection) {
      case 'users':
        records = snap.users.map((u) => ({ ...u, passwordHash: '***PROTECTED***' }));
        break;
      case 'characters':
        records = snap.characters;
        break;
      case 'syncRecords':
      case 'sync':
        records = snap.syncRecords;
        break;
      case 'apiKeys':
        records = snap.apiKeys;
        break;
      case 'auditLogs':
      case 'logs':
        records = snap.auditLogs;
        break;
      case 'gameState':
        records = [snap.gameState];
        break;
      default:
        records = snap.syncRecords.filter((r) => r.collection === collection);
    }

    const search = (req.query.search as string || '').toLowerCase();
    if (search) {
      records = records.filter((r) => JSON.stringify(r).toLowerCase().includes(search));
    }

    res.json({
      collection,
      totalCount: records.length,
      records,
    });
  });

  app.post('/api/db/records', (req: Request, res: Response) => {
    const { collection, record } = req.body;
    if (!collection || !record) {
      return res.status(400).json({ error: 'Collection and record payload are required' });
    }

    if (collection === 'characters') {
      const saved = db.upsertCharacter(record);
      return res.json({ success: true, record: saved });
    }

    const { record: savedRec } = db.pushSyncItem({
      id: record.id,
      collection,
      userId: (req as Request & { sourceAoUser?: any }).sourceAoUser?.id || '',
      data: record.data || record,
    });

    res.json({ success: true, record: savedRec });
  });

  app.delete('/api/db/records/:collection/:id', (req: Request, res: Response) => {
    const { collection, id } = req.params;
    if (collection === 'apiKeys') {
      db.deleteApiKey(id);
      return res.json({ success: true, message: 'API Key deleted' });
    }
    const del = db.deleteSyncItem(id);
    res.json({ success: del, message: 'Record deleted' });
  });

  app.post('/api/db/reset', (req: Request, res: Response) => {
    const restored = db.resetToDefault();
    broadcastSSE('database_reset', { revision: restored.currentRevision });
    res.json({
      success: true,
      message: 'Database restored to initial seed state',
      snapshot: restored,
    });
  });

  app.get('/api/db/export', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="source_ao_database_dump.json"');
    res.send(JSON.stringify(db.getSnapshot(), null, 2));
  });

  // CORS configuration manager
  app.post('/api/cors/allowed-origins', (req: Request, res: Response) => {
    const { origin } = req.body;
    if (!origin) return res.status(400).json({ error: 'Origin is required' });
    const origins = db.addAllowedOrigin(origin);
    res.json({ success: true, allowedOrigins: origins });
  });

  // ==========================================
  // VITE / STATIC CLIENT MIDDLEWARE
  // ==========================================
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    app.use((req: Request, res: Response, next) => {
      if (req.path === '/' || req.path === '/index.html' || req.path.startsWith('/src/')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      next();
    });
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Source AO Gateway] Listening on http://0.0.0.0:${PORT}`);
    console.log(`[Source AO Gateway] Integration ready for https://comercialhmatiasps.com/source-ao/index.html`);
    console.log(`[Source AO Gateway] Client SDK available at http://localhost:${PORT}/source-ao-sdk.js`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
