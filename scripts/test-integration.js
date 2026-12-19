/**
 * Automated Integration Test Suite for Source AO Commercial API
 * Can be run in git branch: 'feature/source-ao-api-integration'
 * Usage: node scripts/test-integration.js [OPTIONAL_API_URL]
 */

const API_BASE = process.argv[2] || process.env.API_URL || 'http://localhost:3000';
const API_KEY = process.env.API_KEY || 'sao_live_comercial_matias_9948271';

async function runTests() {
  console.log(`\n=================================================`);
  console.log(`🚀 Source AO API Commercial Integration Test Suite`);
  console.log(`🎯 Target API: ${API_BASE}`);
  console.log(`🔑 Using Key:  ${API_KEY.substring(0, 15)}...`);
  console.log(`=================================================\n`);

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      process.stdout.write(`⏳ ${name}... `);
      await fn();
      console.log(`\x1b[32m[PASS]\x1b[0m`);
      passed++;
    } catch (err) {
      console.log(`\x1b[31m[FAIL]\x1b[0m: ${err.message}`);
      failed++;
    }
  }

  function assert(condition, message) {
    if (!condition) throw new Error(message || 'Assertion failed');
  }

  let authToken = null;
  const testUserId = `test_${Date.now()}`;

  // Test 1: Health & Telemetry
  await test('1. GET /api/health returns ONLINE status, v2.9.0, and 15m trends', async () => {
    const res = await fetch(`${API_BASE}/api/health`);
    assert(res.ok, `HTTP ${res.status}`);
    const data = await res.json();
    assert(data.status === 'ONLINE' || data.status === 'healthy', `Expected status ONLINE or healthy, got ${data.status}`);
    assert(data.version === '2.9.0', `Expected version 2.9.0, got ${data.version}`);
    assert(data.trends15m && data.trends15m.totalApiRequests, 'Missing trends15m metrics');
  });

  // Test 2: OpenAPI Contract JSON
  await test('2. GET /api/openapi.json returns valid OpenAPI 3.1.0 contract', async () => {
    const res = await fetch(`${API_BASE}/api/openapi.json`);
    assert(res.ok, `HTTP ${res.status}`);
    const spec = await res.json();
    assert(spec.openapi && spec.openapi.startsWith('3.'), 'Invalid OpenAPI version');
    assert(spec.info && spec.info.version === '2.9.0', `Expected OpenAPI v2.9.0, got ${spec.info?.version}`);
    assert(spec.paths && spec.paths['/api/auth/login'], 'Missing /api/auth/login in contract');
    assert(spec.paths['/api/sync/push'], 'Missing /api/sync/push in contract');
    assert(spec.paths['/api/sync/history/export'], 'Missing /api/sync/history/export in contract');
    assert(spec.paths['/api/telemetry/throughput'], 'Missing /api/telemetry/throughput in contract');
  });

  // Test 3: Standalone SDK and Type Definitions
  await test('3. GET /source-ao-sdk.js and /source-ao-sdk.d.ts expose latest namespaces', async () => {
    const [sdkRes, dtsRes] = await Promise.all([
      fetch(`${API_BASE}/source-ao-sdk.js`),
      fetch(`${API_BASE}/source-ao-sdk.d.ts`),
    ]);
    assert(sdkRes.ok, `SDK failed: HTTP ${sdkRes.status}`);
    assert(dtsRes.ok, `Types failed: HTTP ${dtsRes.status}`);
    const sdkText = await sdkRes.text();
    const dtsText = await dtsRes.text();
    assert(sdkText.includes('SourceAOClient'), 'SDK does not contain SourceAOClient class');
    assert(sdkText.includes('this.sourcing') && sdkText.includes('this.telemetry'), 'SDK missing sourcing or telemetry namespace');
    assert(dtsText.includes('exportCsvUrl') && dtsText.includes('readonly sourcing'), 'Type definitions missing updated methods');
  });

  // Test 4: User Registration
  await test('4. POST /api/auth/register creates user & starter character', async () => {
    const res = await fetch(`${API_BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: testUserId,
        email: `${testUserId}@comercialhmatiasps.com`,
        password: 'securePassword2026',
        displayName: 'Automated Tester',
        role: 'player',
      }),
    });
    assert(res.ok, `Registration failed with status ${res.status}`);
    const data = await res.json();
    assert(data.success === true, 'Success flag was not true');
    assert(data.token, 'No token returned');
    authToken = data.token;
  });

  // Test 5: User Login
  await test('5. POST /api/auth/login authenticates test credentials', async () => {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: testUserId,
        password: 'securePassword2026',
      }),
    });
    assert(res.ok, `Login failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.token, 'Login did not provide session token');
  });

  // Test 6: Verify Token Profile
  await test('6. GET /api/auth/me resolves current profile with Bearer token', async () => {
    const res = await fetch(`${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert(res.ok, `Profile fetch failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.user && data.user.username === testUserId, 'Returned user does not match token');
  });

  // Test 7: Push Delta Sync with Conflict Resolution
  let pushedRevision = 0;
  await test('7. POST /api/sync/push commits entity with merge strategy', async () => {
    const res = await fetch(`${API_BASE}/api/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        collection: 'test_saves',
        items: [
          {
            id: `save_${testUserId}`,
            level: 15,
            zone: 'Mazmorra de Ullathorpe',
            gold: 35000,
          },
        ],
        conflictResolution: 'merge',
      }),
    });
    assert(res.ok, `Sync push failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.success === true, 'Sync push was not successful');
    assert(data.newRevision > 0, 'No revision returned');
    pushedRevision = data.newRevision;
  });

  // Test 8: Pull Delta Sync
  await test('8. GET /api/sync/pull retrieves committed delta', async () => {
    const res = await fetch(`${API_BASE}/api/sync/pull?collection=test_saves&sinceRevision=0`, {
      headers: { 'x-api-key': API_KEY },
    });
    assert(res.ok, `Sync pull failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(Array.isArray(data.items), 'Expected items array');
    const item = data.items.find((i) => i.id === `save_${testUserId}`);
    assert(item, 'Pushed save item not found in pull payload');
  });

  // Test 9: Real-Time Broadcast Publishing
  await test('9. POST /api/realtime/broadcast emits live world event', async () => {
    const res = await fetch(`${API_BASE}/api/realtime/broadcast`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY,
      },
      body: JSON.stringify({
        message: 'Integration test broadcast event',
        eventType: 'test_event',
        channel: 'global',
      }),
    });
    assert(res.ok, `Broadcast failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.success === true, 'Broadcast report not successful');
  });

  // Test 10: Official Source AO Search & Verified Matches in Angola
  await test('10. GET /api/search evaluates materials & supplier evidence', async () => {
    const res = await fetch(`${API_BASE}/api/search?q=cinta%20PP%209mm&location=Luanda`);
    assert(res.ok, `Search failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(Array.isArray(data.matches), 'Matches must be an array');
    assert(data.matches.length > 0, 'No matches found for cinta PP 9mm');
    assert(data.best, 'Best match missing');
  });

  // Test 11: Official Source AO Search Intelligence
  await test('11. GET /api/search-intelligence generates query variants plan', async () => {
    const res = await fetch(`${API_BASE}/api/search-intelligence?q=formol%2037%25%201L%20urgente&location=Luanda`);
    assert(res.ok, `Search intelligence failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.ok === true, 'Intelligence ok status false');
    assert(data.plan && data.plan.query_variants?.length > 0, 'Missing query variants');
  });

  // Test 12: Official Source AO Sourcing Request (RFQ) Submission
  let createdRfqId = null;
  let clientToken = 'tok_test_' + Date.now();
  await test('12. POST /api/sourcing-requests registers RFQ & returns tracking', async () => {
    const res = await fetch(`${API_BASE}/api/sourcing-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_token: clientToken,
        items: [{ name: 'Cinta PP 9 mm para arquear', quantity: 2, unit: 'rolo' }],
        delivery: { location: 'Viana, Luanda', urgency: 'urgent' },
        contact: { name: 'Matias Test', email: 'test@comercialhmatiasps.com', phone: '+244 948 806 673', buyer_type: 'company' },
        language: 'pt',
        origin: 'search',
      }),
    });
    assert(res.ok, `RFQ post failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.ok === true, 'RFQ response not ok');
    assert(data.request && data.request.reference.startsWith('RFQ-AO-2026-'), 'Invalid reference format');
    assert(data.request.status_path, 'Missing status_path');
    createdRfqId = data.request.id;
  });

  // Test 13: Track Private RFQ
  await test('13. GET /api/sourcing-requests/:id tracks RFQ status', async () => {
    const res = await fetch(`${API_BASE}/api/sourcing-requests/${createdRfqId}?token=${clientToken}`);
    assert(res.ok, `RFQ track failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.ok === true, 'RFQ track not ok');
    assert(data.request && data.request.id === createdRfqId, 'Returned request id does not match');
  });

  // Test 14: 60-Minute API Throughput Telemetry
  await test('14. GET /api/telemetry/throughput returns 60m buckets & summary', async () => {
    const res = await fetch(`${API_BASE}/api/telemetry/throughput`);
    assert(res.ok, `Telemetry failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.ok === true && Array.isArray(data.buckets) && data.buckets.length > 0, 'Telemetry buckets missing');
    assert(data.summary && data.summary.trends15m, 'Telemetry summary trends15m missing');
  });

  // Test 15: Sync History JSON & CSV Export
  await test('15. GET /api/sync/history and /api/sync/history/export return JSON & CSV', async () => {
    const [jsonRes, csvRes] = await Promise.all([
      fetch(`${API_BASE}/api/sync/history?limit=10`),
      fetch(`${API_BASE}/api/sync/history/export?limit=10`),
    ]);
    assert(jsonRes.ok, `Sync history JSON failed: HTTP ${jsonRes.status}`);
    assert(csvRes.ok, `Sync history CSV failed: HTTP ${csvRes.status}`);
    const jsonData = await jsonRes.json();
    const csvText = await csvRes.text();
    assert(jsonData.ok === true && Array.isArray(jsonData.history), 'Invalid sync history JSON');
    assert(csvText.includes('Revision,Transaction_ID,Timestamp_ISO'), 'Invalid CSV header');
  });

  // Test 16: Update RFQ with Commercial Proposal & Timeline Persistence
  await test('16. PATCH /api/sourcing-requests/:id appends timeline & commercial proposal', async () => {
    const patchRes = await fetch(`${API_BASE}/api/sourcing-requests/${createdRfqId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'proposal_ready',
        note: 'Proposta formal emitida pelo departamento comercial.',
        proposal: {
          supplier_name: 'HMATIAS Supply Angola',
          total_kz: 195000,
          lead_time_days: 2,
        },
      }),
    });
    assert(patchRes.ok, `RFQ patch failed: HTTP ${patchRes.status}`);
    const patchData = await patchRes.json();
    assert(patchData.ok === true && patchData.request.status === 'proposal_ready', 'Status did not update to proposal_ready');
    assert(Array.isArray(patchData.request.timeline) && patchData.request.timeline.length >= 2, 'Timeline entry not appended');
    assert(Array.isArray(patchData.request.proposals) && patchData.request.proposals.length >= 1, 'Proposal not persisted');

    const trackRes = await fetch(`${API_BASE}/api/sourcing-requests/${createdRfqId}?token=${clientToken}`);
    const trackData = await trackRes.json();
    assert(trackData.request?.proposals?.length >= 1 && trackData.request?.timeline?.length >= 2, 'Proposal/timeline missing in tracking');
  });

  // Test 17: Flat Form RFQ Payload Compatibility
  await test('17. POST /api/sourcing-requests accepts flat HTML form fields', async () => {
    const res = await fetch(`${API_BASE}/api/sourcing-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product: 'Tubo PVC 110mm',
        quantity: 20,
        unit: 'barra',
        location: 'Talatona, Luanda',
        requester_name: 'Eng. Pedro',
        email: 'pedro@obra.ao',
        phone: '+244 922 000 111',
      }),
    });
    assert(res.status === 201, `Flat RFQ failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.ok === true && data.request?.reference?.startsWith('RFQ-AO-2026-'), 'Flat RFQ missing reference');
  });

  // Test 18: Website Forms Ingestion, Listing & Conversion to RFQ
  let createdFormId = null;
  await test('18. Website Forms (/api/forms/submit, list, export, convert-to-rfq)', async () => {
    const submitRes = await fetch(`${API_BASE}/api/forms/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formType: 'quote',
        name: 'Maria Fernandes',
        company: 'AgroViana Lda',
        email: 'compras@agroviana.ao',
        phone: '+244 923 111 222',
        location: 'Viana, Luanda',
        subject: 'Cotação filme stretch',
        message: 'Precisamos de 15 bobines filme stretch industrial.',
      }),
    });
    assert(submitRes.status === 201, `Form submit failed: HTTP ${submitRes.status}`);
    const submitData = await submitRes.json();
    assert(submitData.ok === true && submitData.submission?.reference?.startsWith('FRM-AO-2026-'), 'Invalid form reference');
    createdFormId = submitData.submission.id;

    const [listRes, csvRes] = await Promise.all([
      fetch(`${API_BASE}/api/forms/submissions`),
      fetch(`${API_BASE}/api/forms/submissions/export`),
    ]);
    assert(listRes.ok && csvRes.ok, 'Forms list or CSV export failed');
    const csvText = await csvRes.text();
    assert(csvText.includes('Reference,ID,Form_Type,Status'), 'Invalid forms CSV header');

    const convertRes = await fetch(`${API_BASE}/api/forms/submissions/${createdFormId}/convert-to-rfq`, {
      method: 'POST',
    });
    assert(convertRes.status === 201, `Form conversion failed: HTTP ${convertRes.status}`);
    const convertData = await convertRes.json();
    assert(convertData.ok === true && convertData.rfq?.reference?.startsWith('RFQ-AO-2026-'), 'Converted RFQ missing reference');
  });

  // Test 19: GitHub PR #327 Bridge Configuration & Input Validation
  await test('19. GET /api/github/config and /api/github/pr validation', async () => {
    const cfgRes = await fetch(`${API_BASE}/api/github/config`);
    assert(cfgRes.ok, `GitHub config failed: HTTP ${cfgRes.status}`);
    const cfgData = await cfgRes.json();
    assert(cfgData.ok === true && cfgData.config?.prNumber === 327, 'Default PR number should be 327');

    const badPrRes = await fetch(`${API_BASE}/api/github/pr?repo=invalid_repo_format`);
    assert(badPrRes.status === 400, `Expected 400 for invalid repo format, got ${badPrRes.status}`);
  });

  // Test 20: PEDIDO COMERCIAL Endpoint (Validation & Confirmed Registration)
  await test('20. POST /api/sourcing/commercial-order validates consent/secrets & confirms order', async () => {
    const noConsentRes = await fetch(`${API_BASE}/api/sourcing/commercial-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Henrique Fernandes Matias',
        telefone: '+244948806673',
        area_servico: 'Manutenção de instalações',
        local: 'Luanda',
        descricao: 'Manutenção de quadros elétricos',
        consent: false,
      }),
    });
    assert(noConsentRes.status === 400, `Expected 400 without consent, got ${noConsentRes.status}`);

    const sensitiveRes = await fetch(`${API_BASE}/api/sourcing/commercial-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Henrique Fernandes Matias',
        telefone: '+244948806673',
        area_servico: 'Manutenção de instalações',
        local: 'Luanda',
        descricao: 'IBAN AO06004000001234567890123',
        consent: true,
      }),
    });
    assert(sensitiveRes.status === 400, `Expected 400 on sensitive IBAN, got ${sensitiveRes.status}`);

    const okRes = await fetch(`${API_BASE}/api/sourcing/commercial-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Henrique Fernandes Matias',
        empresa: 'Prestacao de Servicos e Construcao Civil',
        email: 'geral@comercialhmatiasps.com',
        telefone: '+244948806673',
        area_servico: 'Manutenção de instalações',
        local: 'Luanda',
        prazo: 'Esta semana',
        descricao: 'Manutenção preventiva das instalações em Luanda.',
        consent: true,
      }),
    });
    assert(okRes.status === 201, `Commercial order failed: HTTP ${okRes.status}`);
    const data = await okRes.json();
    assert(data.ok === true && data.confirmed === true, 'Commercial order not confirmed');
    assert(data.reference && data.reference.startsWith('RFQ-AO-2026-'), 'Missing RFQ reference');
    assert(data.formReference && data.formReference.startsWith('FRM-AO-2026-'), 'Missing form reference');
    assert(data.trackingPath && data.notice, 'Missing trackingPath or legal notice');
  });

  // Test 21: Google Search Grounding Endpoint Validation & Contract
  await test('21. POST /api/search/grounding validates empty query & exposes contract', async () => {
    const emptyRes = await fetch(`${API_BASE}/api/search/grounding`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '' }),
    });
    assert(emptyRes.status === 400, `Expected 400 for empty query, got ${emptyRes.status}`);

    const specRes = await fetch(`${API_BASE}/api/openapi.json`);
    const spec = await specRes.json();
    assert(spec.paths['/api/search/grounding'] && spec.paths['/api/sourcing/commercial-order'], 'OpenAPI missing new routes');
    assert(spec.paths['/ready'] && spec.paths['/api/website-leads'], 'OpenAPI missing PR #327 lead routes');
  });

  // Test 22: PR #327 Readiness & Website Lead Intake Protocol
  await test('22. GET /ready & POST /api/website-leads match PR #327 contract', async () => {
    const [readyRes, cfgRes] = await Promise.all([
      fetch(`${API_BASE}/ready`),
      fetch(`${API_BASE}/api/website-leads/config`),
    ]);
    assert(readyRes.ok && cfgRes.ok, 'Readiness or website-leads config failed');
    const readyData = await readyRes.json();
    const cfgData = await cfgRes.json();
    assert(readyData.ready === true, 'Expected ready: true from /ready');
    assert(cfgData.enabled === true, 'Expected enabled: true from /api/website-leads/config');

    const badLeadRes = await fetch(`${API_BASE}/api/website-leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'contact', name: 'Teste', phone: '+244900000000', consent: false }),
    });
    assert(badLeadRes.status === 400, `Expected 400 without consent, got ${badLeadRes.status}`);

    const leadRes = await fetch(`${API_BASE}/api/website-leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'supply',
        name: 'Henrique Fernandes Matias',
        company: 'Prestacao de Servicos e Construcao Civil',
        phone: '+244948806673',
        email: 'geral@comercialhmatiasps.com',
        service: 'Aquisição e fornecimento técnico',
        location: 'Luanda',
        details: 'Teste integração PR #327 website-lead-intake.js',
        consent: true,
        website: '',
      }),
    });
    assert(leadRes.status === 201, `Expected 201 from /api/website-leads, got ${leadRes.status}`);
    const leadData = await leadRes.json();
    assert(leadData.saved === true, 'Expected saved: true');
    assert(/^HM-\d{8}-[A-Z0-9]{8}$/.test(leadData.reference || ''), `Invalid HM reference: ${leadData.reference}`);
    assert(leadData.rfqReference && leadData.rfqReference.startsWith('RFQ-AO-2026-'), 'Missing linked RFQ reference');
  });

  // Test 23: Linked GitHub Repo PR #327 Default Configuration
  await test('23. GET /api/github/config resolves matias500mhf-star/hmatias-website PR #327', async () => {
    const res = await fetch(`${API_BASE}/api/github/config`);
    assert(res.ok, `GitHub config failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.config?.repo === 'matias500mhf-star/hmatias-website', `Unexpected repo: ${data.config?.repo}`);
    assert(data.config?.prNumber === 327, `Unexpected PR number: ${data.config?.prNumber}`);
  });

  // Test 24: PR #327 Source AO Catalog Alias
  await test('24. GET /api/source-ao/catalog and .json return items & taxonomy arrays', async () => {
    const [r1, r2] = await Promise.all([
      fetch(`${API_BASE}/api/source-ao/catalog`),
      fetch(`${API_BASE}/api/source-ao/catalog.json`),
    ]);
    assert(r1.ok && r2.ok, 'Source AO catalog endpoint failed');
    const d1 = await r1.json();
    assert(Array.isArray(d1.items) && Array.isArray(d1.taxonomy), 'Catalog missing items/taxonomy arrays');
  });

  // Test 25: PR #327 Automation Status
  await test('25. GET /api/automation/status returns active status & opportunity count', async () => {
    const res = await fetch(`${API_BASE}/api/automation/status`);
    assert(res.ok, `Automation status failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.ok === true && data.status === 'active' && typeof data.opportunities_count === 'number', 'Invalid automation status payload');
  });

  // Test 26: PR #327 Public Intake Config
  await test('26. GET /api/public-intake/config exposes RFQ & partner intake endpoints', async () => {
    const res = await fetch(`${API_BASE}/api/public-intake/config`);
    assert(res.ok, `Public intake config failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.ok === true && data.enabled === true && data.endpoints?.partnerApplications === '/api/partner-applications', 'Invalid public intake config');
  });

  // Test 27: PR #327 Partner Applications (validation, create, duplicate check)
  await test('27. POST /api/partner-applications validates, registers & detects duplicates', async () => {
    const uniqueNif = `500${Date.now().toString().slice(-7)}`;
    const honeypotRes = await fetch(`${API_BASE}/api/partner-applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        registration_number: uniqueNif,
        email: 'bot@spam.ao',
        capabilities: ['supply'],
        privacy_consent: true,
        website_url: 'http://spam.example',
      }),
    });
    assert(honeypotRes.status === 400, `Expected 400 on honeypot, got ${honeypotRes.status}`);

    const createRes = await fetch(`${API_BASE}/api/partner-applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company_name: 'Metalúrgica Teste Angola Lda',
        registration_number: uniqueNif,
        partner_type: 'supplier',
        country_code: 'AO',
        locality: 'Viana, Luanda',
        website: 'https://metalurgica.ao',
        email: 'parceiro@metalurgica.ao',
        capabilities: ['industrial-supply', 'logistics'],
        privacy_consent: true,
      }),
    });
    assert(createRes.status === 201, `Partner create failed: HTTP ${createRes.status}`);
    const created = await createRes.json();
    assert(created.ok === true && created.duplicate === false && created.reference?.startsWith('PRT-AO-2026-'), 'Invalid partner registration');

    const dupRes = await fetch(`${API_BASE}/api/partner-applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company_name: 'Metalúrgica Teste Angola Lda',
        registration_number: uniqueNif,
        email: 'parceiro@metalurgica.ao',
        capabilities: ['industrial-supply'],
        privacy_consent: true,
      }),
    });
    assert(dupRes.status === 200, `Expected 200 on duplicate NIF, got ${dupRes.status}`);
    const dupData = await dupRes.json();
    assert(dupData.duplicate === true && dupData.reference === created.reference, 'Duplicate detection mismatch');
  });

  // Test 28: PR #327 Purchase Order Tracking (/api/purchase-orders/:id)
  await test('28. GET /api/purchase-orders/:id enforces token & returns PO status', async () => {
    const badRes = await fetch(`${API_BASE}/api/purchase-orders/PO-AO-2026-0001?token=wrong`);
    assert(badRes.status === 403, `Expected 403 for invalid PO token, got ${badRes.status}`);

    const okRes = await fetch(`${API_BASE}/api/purchase-orders/PO-AO-2026-0001?token=po_tok_hmatias_demo_2026`);
    assert(okRes.ok, `Expected 200 for valid PO token, got ${okRes.status}`);
    const data = await okRes.json();
    assert(data.ok === true && data.purchase_order?.po_code === 'PO-AO-2026-0001', 'Invalid purchase_order payload');
    assert(data.purchase_order?.client_token === undefined, 'client_token must not leak in tracking response');
  });

  // Test 29: Update Partner Application Status (PATCH /api/partner-applications/:id)
  await test('29. PATCH /api/partner-applications/:id updates review status', async () => {
    const listRes = await fetch(`${API_BASE}/api/partner-applications`);
    assert(listRes.ok, `GET partner-applications failed: HTTP ${listRes.status}`);
    const listData = await listRes.json();
    const target = (listData.applications || [])[0];
    assert(target && target.id, 'No partner application found to update');

    const badRes = await fetch(`${API_BASE}/api/partner-applications/${target.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'invalid_state' }),
    });
    assert(badRes.status === 400, `Expected 400 for invalid status, got ${badRes.status}`);

    const patchRes = await fetch(`${API_BASE}/api/partner-applications/${target.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'under_review', note: 'Em verificação documental pela HMATIAS.' }),
    });
    assert(patchRes.ok, `PATCH partner-application failed: HTTP ${patchRes.status}`);
    const patchData = await patchRes.json();
    assert(patchData.ok === true && patchData.application?.status === 'under_review', 'Status did not update to under_review');
  });

  // Test 30: Approve Proposal -> Auto-Issue Purchase Order (POST /api/sourcing-requests/:id/approve-proposal)
  await test('30. POST /api/sourcing-requests/:id/approve-proposal awards RFQ and emits PO', async () => {
    assert(createdRfqId, 'createdRfqId missing from Test 12');
    const approveRes = await fetch(`${API_BASE}/api/sourcing-requests/${createdRfqId}/approve-proposal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposalIndex: 0 }),
    });
    assert(approveRes.status === 201, `Approve proposal failed: HTTP ${approveRes.status}`);
    const data = await approveRes.json();
    assert(data.ok === true, 'Approve response not ok');
    assert(data.request?.status === 'awarded', `Expected awarded status, got ${data.request?.status}`);
    assert(data.purchase_order?.po_code?.startsWith('PO-AO-2026-'), 'Invalid emitted PO code');
    assert(data.purchase_order?.client_token, 'Missing emitted PO client_token');

    const trackPoRes = await fetch(
      `${API_BASE}/api/purchase-orders/${data.purchase_order.po_code}?token=${data.purchase_order.client_token}`
    );
    assert(trackPoRes.ok, `Issued PO tracking failed: HTTP ${trackPoRes.status}`);
    const trackPoData = await trackPoRes.json();
    assert(
      trackPoData.ok === true && trackPoData.purchase_order?.po_code === data.purchase_order.po_code,
      'Tracked PO code mismatch'
    );
  });

  // Test 31: Executive Analytics Endpoint
  await test('31. GET /api/analytics/executive returns Kz financials & 4-stage funnel', async () => {
    const res = await fetch(`${API_BASE}/api/analytics/executive`);
    assert(res.ok, `Executive analytics failed: HTTP ${res.status}`);
    const data = await res.json();
    assert(data.ok === true, 'Expected ok: true');
    assert(data.financials && data.financials.currency === 'AOA', 'Missing AOA financials');
    assert(Array.isArray(data.funnel) && data.funnel.length === 4, 'Expected 4-stage funnel');
  });

  // Test 32: Full 3-Way Matching Auto-Evaluation (DIVERGENCIA -> APROVADO)
  await test('32. PATCH /api/purchase-orders/:id auto-evaluates 3-Way Matching', async () => {
    const discRes = await fetch(`${API_BASE}/api/purchase-orders/PO-AO-2026-0001`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        three_way_match: {
          po_amount_kz: 185000,
          delivery_note_ref: 'GR-AO-2026-0088',
          delivery_qty_ok: true,
          invoice_ref: 'FT-2026-0500',
          invoice_amount_kz: 190000,
        },
      }),
    });
    assert(discRes.ok, `3-Way discrepancy patch failed: HTTP ${discRes.status}`);
    const discData = await discRes.json();
    assert(discData.purchase_order?.three_way_match_status === 'DIVERGENCIA', 'Expected DIVERGENCIA on 5000 Kz variance');
    assert(discData.purchase_order?.three_way_match?.variance_kz === 5000, 'Expected variance_kz === 5000');

    const okRes = await fetch(`${API_BASE}/api/purchase-orders/PO-AO-2026-0001`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        three_way_match: {
          po_amount_kz: 185000,
          delivery_note_ref: 'GR-AO-2026-0088',
          delivery_qty_ok: true,
          invoice_ref: 'FT-2026-0500',
          invoice_amount_kz: 185000,
        },
      }),
    });
    assert(okRes.ok, `3-Way approve patch failed: HTTP ${okRes.status}`);
    const okData = await okRes.json();
    assert(okData.purchase_order?.three_way_match_status === 'APROVADO', 'Expected APROVADO when balanced');
    assert(okData.purchase_order?.three_way_match?.variance_kz === 0, 'Expected variance_kz === 0');
  });

  // Test 33: Purchase Order & Partner CSV Exports
  await test('33. GET /api/purchase-orders/export & /api/partner-applications/export return CSV', async () => {
    const [poCsvRes, prtCsvRes] = await Promise.all([
      fetch(`${API_BASE}/api/purchase-orders/export`),
      fetch(`${API_BASE}/api/partner-applications/export`),
    ]);
    assert(poCsvRes.ok && prtCsvRes.ok, 'CSV export endpoint failed');
    const poCsv = await poCsvRes.text();
    const prtCsv = await prtCsvRes.text();
    assert(poCsv.includes('PO_Code,RFQ_Reference,Supplier'), 'Invalid PO CSV header');
    assert(prtCsv.includes('Reference,Company,NIF,Partner_Type'), 'Invalid Partner CSV header');
  });

  // Test 34: Drop-in smart-rfq.js PR #327 Bridge & Strict Login Rejection
  await test('34. GET /source-ao/smart-rfq.js serves bridge & invalid login returns 401', async () => {
    const scriptRes = await fetch(`${API_BASE}/source-ao/smart-rfq.js`);
    assert(scriptRes.ok, `smart-rfq.js failed: HTTP ${scriptRes.status}`);
    const scriptText = await scriptRes.text();
    assert(scriptText.includes('SourceAOSmartRfq') && scriptText.includes('/api/sourcing-requests'), 'smart-rfq.js missing live bridge');

    const badLogin = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'matias_admin', password: 'wrong_password_xyz' }),
    });
    assert(badLogin.status === 401, `Expected 401 on wrong password, got ${badLogin.status}`);
  });

  // Test 35: RFQ CSV Export Endpoint
  await test('35. GET /api/sourcing-requests/export returns RFC 4180 CSV', async () => {
    const csvRes = await fetch(`${API_BASE}/api/sourcing-requests/export`);
    assert(csvRes.ok, `RFQ CSV export failed: HTTP ${csvRes.status}`);
    const ct = csvRes.headers.get('content-type') || '';
    assert(ct.includes('text/csv'), `Expected text/csv content-type, got ${ct}`);
    const csvText = await csvRes.text();
    assert(csvText.includes('Reference,Status,Company,Contact_Name'), 'Invalid RFQ CSV header');
    assert(csvText.includes('RFQ-AO-'), 'Expected at least one RFQ row in CSV');

    const filteredRes = await fetch(`${API_BASE}/api/sourcing-requests/export?status=awarded`);
    assert(filteredRes.ok, `Filtered RFQ CSV failed: HTTP ${filteredRes.status}`);
  });

  console.log(`\n-------------------------------------------------`);
  console.log(`📊 Test Summary: ${passed} passed, ${failed} failed`);
  if (failed === 0) {
    console.log(`\x1b[32m🎉 ALL INTEGRATION CONTRACT TESTS PASSED SUCCESSFULLY!\x1b[0m`);
    console.log(`Ready for branch merge and pull request review.`);
  } else {
    console.log(`\x1b[31m⚠️ Some tests failed. Inspect the logs above.\x1b[0m`);
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
