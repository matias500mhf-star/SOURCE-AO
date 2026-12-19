/**
 * OpenAPI Contract, SDK Code & Git Branch CI/CD Guide
 * Prepared for https://comercialhmatiasps.com/source-ao/index.html
 */

import React, { useState, useEffect } from 'react';
import {
  Download,
  Copy,
  Check,
  FileCode,
  GitBranch,
  ShieldCheck,
  Play,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Terminal,
  Code2,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import { SOURCE_AO_OPENAPI_SPEC } from '../server/openapi.ts';
import { SOURCE_AO_SDK_D_TS } from '../server/sdkTypes.ts';

interface ContractViewProps {
  copyToClipboard: (text: string, id: string) => void;
  copiedKey: string | null;
}

interface TestRunResult {
  name: string;
  endpoint: string;
  status: 'pending' | 'success' | 'failed';
  latencyMs?: number;
  details?: string;
}

export default function ContractView({ copyToClipboard, copiedKey }: ContractViewProps) {
  const [format, setFormat] = useState<'json' | 'yaml' | 'typescript'>('json');
  const [yamlText, setYamlText] = useState<string>('');
  const [runningTests, setRunningTests] = useState<boolean>(false);
  const [testResults, setTestResults] = useState<TestRunResult[]>([]);

  useEffect(() => {
    // Fetch formatted YAML from endpoint
    fetch('/api/openapi.yaml')
      .then((res) => res.text())
      .then((txt) => setYamlText(txt))
      .catch(() => setYamlText('// Erro ao carregar YAML da API'));
  }, []);

  const openApiJsonString = JSON.stringify(SOURCE_AO_OPENAPI_SPEC, null, 2);

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRunLiveTests = async () => {
    setRunningTests(true);
    const tests: TestRunResult[] = [
      { name: 'Gateway Health & 15m Trends', endpoint: '/api/health', status: 'pending' },
      { name: '60-Min Throughput Telemetry', endpoint: '/api/telemetry/throughput', status: 'pending' },
      { name: 'OpenAPI 3.1.0 Specification Contract', endpoint: '/api/openapi.json', status: 'pending' },
      { name: 'Commercial SDK Script Availability', endpoint: '/source-ao-sdk.js', status: 'pending' },
      { name: 'TypeScript Definitions Contract', endpoint: '/source-ao-sdk.d.ts', status: 'pending' },
      { name: 'Sync Engine Health & Status', endpoint: '/api/sync/status', status: 'pending' },
      { name: 'Sync History Audit Log', endpoint: '/api/sync/history?limit=10', status: 'pending' },
      { name: 'Sync History CSV Export', endpoint: '/api/sync/history/export?limit=10', status: 'pending' },
      { name: 'Commercial API Key Validation', endpoint: '/api/auth/me', status: 'pending' },
      { name: 'Angola Material Search', endpoint: '/api/search?q=cinta%20PP%209mm&location=Luanda', status: 'pending' },
      { name: 'Angola Opportunities Radar', endpoint: '/api/opportunities', status: 'pending' },
      { name: 'Website Forms Submissions', endpoint: '/api/forms/submissions', status: 'pending' },
      { name: 'GitHub PR #327 Config', endpoint: '/api/github/config', status: 'pending' },
      { name: 'Database Character Repository', endpoint: '/api/game/characters', status: 'pending' },
    ];
    setTestResults([...tests]);

    for (let i = 0; i < tests.length; i++) {
      const t = tests[i];
      const start = performance.now();
      try {
        const headers: Record<string, string> = {}; // Same-origin HttpOnly session cookie is sent by the browser.
        const res = await fetch(t.endpoint, { headers });
        const latency = Math.round(performance.now() - start);
        if (res.ok) {
          tests[i] = { ...t, status: 'success', latencyMs: latency, details: `HTTP ${res.status} OK` };
        } else {
          tests[i] = { ...t, status: 'failed', latencyMs: latency, details: `HTTP ${res.status} ${res.statusText}` };
        }
      } catch (err: any) {
        tests[i] = { ...t, status: 'failed', details: err.message };
      }
      setTestResults([...tests]);
    }
    setRunningTests(false);
  };

  return (
    <div className="space-y-6">
      {/* Title & Overview Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h2 className="text-xl font-bold text-white flex items-center space-x-2">
              <FileCode className="w-5 h-5 text-cyan-400" />
              <span>Contrato Formal da API &amp; SDK Comercial (OpenAPI 3.1.0)</span>
            </h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800">
              Pronto para Branch &amp; CI/CD
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 max-w-3xl">
            Obtenha o contrato formal dos endpoints comerciais do Source AO e o SDK TypeScript para integrar em branch separada no seu repositório da <strong className="text-cyan-300">comercialhmatiasps.com</strong>, garantindo testes e revisão de código antes da publicação.
          </p>
        </div>

        {/* Action Downloads */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => downloadFile(openApiJsonString, 'source_ao_openapi.json', 'application/json')}
            className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center space-x-1.5 shadow transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>OpenAPI JSON</span>
          </button>
          <button
            onClick={() => downloadFile(yamlText, 'source_ao_openapi.yaml', 'text/yaml')}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center space-x-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>OpenAPI YAML</span>
          </button>
          <button
            onClick={() => downloadFile(SOURCE_AO_SDK_D_TS, 'source-ao-sdk.d.ts', 'text/plain')}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center space-x-1.5 shadow transition"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>SDK Types (.d.ts)</span>
          </button>
        </div>
      </div>

      {/* Step-by-step Git Branch & Review Guide */}
      <div className="rounded-xl bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-indigo-900/40 p-5 space-y-4">
        <div className="flex items-center space-x-2 text-indigo-400 text-sm font-semibold">
          <GitBranch className="w-4 h-4" />
          <span>Fluxo Recomendado: Integração em Branch Separada &amp; Submissão para Revisão</span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          Para integrar o Source AO na página <code className="text-cyan-300">comercialhmatiasps.com/source-ao/index.html</code> de forma segura, siga o fluxo de trabalho abaixo criando uma nova branch e rodando a suíte de testes de integração:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-lg space-y-2">
            <span className="text-[10px] uppercase font-bold text-cyan-400 tracking-wider">Passo 1: Branch</span>
            <div className="font-semibold text-white">Criar Branch Separada</div>
            <pre className="text-[10px] font-mono bg-slate-900 p-2 rounded text-slate-300 overflow-x-auto">
git checkout -b feature/source-ao-api-integration
            </pre>
            <p className="text-[11px] text-slate-400">Isola as alterações sem afetar a versão de produção.</p>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-lg space-y-2">
            <span className="text-[10px] uppercase font-bold text-indigo-400 tracking-wider">Passo 2: Contrato</span>
            <div className="font-semibold text-white">Adicionar SDK / Tipos</div>
            <pre className="text-[10px] font-mono bg-slate-900 p-2 rounded text-slate-300 overflow-x-auto">
curl -O {window.location.origin}/source-ao-sdk.d.ts
            </pre>
            <p className="text-[11px] text-slate-400">Importe os tipos TypeScript ou o script do SDK comercial.</p>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-lg space-y-2">
            <span className="text-[10px] uppercase font-bold text-amber-400 tracking-wider">Passo 3: Testar</span>
            <div className="font-semibold text-white">Executar Teste Automatizado</div>
            <pre className="text-[10px] font-mono bg-slate-900 p-2 rounded text-slate-300 overflow-x-auto">
node scripts/test-integration.js
            </pre>
            <p className="text-[11px] text-slate-400">Valida autenticação, sync delta e streaming em tempo real.</p>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-lg space-y-2">
            <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">Passo 4: Revisão</span>
            <div className="font-semibold text-white">Submeter Pull Request</div>
            <pre className="text-[10px] font-mono bg-slate-900 p-2 rounded text-slate-300 overflow-x-auto">
git push origin feature/source-ao-api-integration
            </pre>
            <p className="text-[11px] text-slate-400">A equipe revisa os contratos antes de qualquer merge final.</p>
          </div>
        </div>
      </div>

      {/* Live Contract Test Runner in Browser */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white text-sm flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Validador de Contrato de API (Ambiente de Testes)</span>
            </h3>
            <p className="text-xs text-slate-400">
              Executa chamadas de validação contra todos os endpoints especificados no OpenAPI para confirmar estabilidade.
            </p>
          </div>

          <button
            onClick={handleRunLiveTests}
            disabled={runningTests}
            className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center space-x-2 shadow transition"
          >
            <Play className={`w-3.5 h-3.5 ${runningTests ? 'animate-spin' : ''}`} />
            <span>{runningTests ? 'Validando Contratos...' : 'Executar Validação de Contrato Agora'}</span>
          </button>
        </div>

        {testResults.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2">
            {testResults.map((t, idx) => (
              <div
                key={idx}
                className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-medium text-white flex items-center space-x-1.5">
                    {t.status === 'success' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    {t.status === 'failed' && <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                    {t.status === 'pending' && <span className="w-3 h-3 rounded-full bg-cyan-400 animate-ping shrink-0" />}
                    <span className="truncate">{t.name}</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5">{t.endpoint}</div>
                </div>
                <div className="text-right">
                  {t.latencyMs !== undefined && (
                    <span className="text-[10px] font-mono text-cyan-300">{t.latencyMs} ms</span>
                  )}
                  {t.details && <div className="text-[9px] text-slate-400">{t.details}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Commercial Endpoints Matrix */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
        <h3 className="font-semibold text-white text-sm flex items-center space-x-2">
          <BookOpen className="w-4 h-4 text-cyan-400" />
          <span>Matriz de Endpoints Comerciais (Source AO Gateway)</span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-slate-400 uppercase font-mono text-[10px]">
              <tr>
                <th className="p-2.5 rounded-l">Método</th>
                <th className="p-2.5">Endpoint Comercial</th>
                <th className="p-2.5">Autenticação</th>
                <th className="p-2.5">Descrição do Contrato</th>
                <th className="p-2.5 rounded-r">Resposta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {[
                { method: 'GET', path: '/api/search', auth: 'Público', desc: 'Pesquisa técnica de materiais e fornecedores verificados em Angola', resp: '200 OK (Matches + Best)' },
                { method: 'GET', path: '/api/search-intelligence', auth: 'Público', desc: 'Plano de variantes de pesquisa e parsing de especificações', resp: '200 OK (Plan Object)' },
                { method: 'POST', path: '/api/search/grounding', auth: 'Público', desc: 'Pesquisa Web em tempo real via Google Search Grounding (gemini-4-hydrogen)', resp: '200 OK (Summary + Sources)' },
                { method: 'GET', path: '/api/opportunities', auth: 'Público', desc: 'Radar de oportunidades comerciais e RFQs ativas em Angola', resp: '200 OK (Opportunities)' },
                { method: 'POST', path: '/api/sourcing-requests', auth: 'Público / Token', desc: 'Registo oficial de pedido de cotação (RFQ) com rastreio privado', resp: '201 Created (RFQ)' },
                { method: 'POST', path: '/api/sourcing/commercial-order', auth: 'Público (CORS)', desc: 'Registo confirmado do formulário PEDIDO COMERCIAL com validação de consentimento', resp: '201 Created (Confirmed Ref)' },
                { method: 'POST', path: '/api/forms/submit', auth: 'Público (CORS)', desc: 'Ingestão de formulários do site (contacto, orçamento, fornecedor) + conversão RFQ', resp: '201 Created (Form)' },
                { method: 'GET', path: '/api/forms/submissions', auth: 'Público / Scoped', desc: 'Listagem de formulários submetidos pelo website comercial', resp: '200 OK (Submissions)' },
                { method: 'POST', path: '/api/forms/submissions/:id/convert-to-rfq', auth: 'Público / Scoped', desc: 'Converte um formulário recebido num pedido RFQ rastreável', resp: '201 Created (RFQ)' },
                { method: 'GET', path: '/api/github/pr', auth: 'Público', desc: 'Inspeção de Pull Request público do GitHub (ex.: PR #327) e diffs', resp: '200 OK (PR Diagnostics)' },
                { method: 'POST', path: '/api/auth/register', auth: 'Público', desc: 'Registro de conta, classe e geração de personagem inicial', resp: '201 Created (Token + User)' },
                { method: 'POST', path: '/api/auth/login', auth: 'Público', desc: 'Login comercial e emissão de Bearer token', resp: '200 OK (Token + User)' },
                { method: 'GET', path: '/api/auth/me', auth: 'Bearer / x-api-key', desc: 'Validação de perfil e verificação de permissões ativas', resp: '200 OK (User Profile)' },
                { method: 'POST', path: '/api/sync/push', auth: 'Bearer / x-api-key', desc: 'Sincronização delta com resolução de conflito (merge)', resp: '200 OK (Revision + Synced)' },
                { method: 'GET', path: '/api/sync/pull', auth: 'Bearer / x-api-key', desc: 'Download de deltas modificados desde uma revisão específica', resp: '200 OK (Delta Items)' },
                { method: 'GET', path: '/api/sync/history', auth: 'Público / Scoped', desc: 'Histórico recente de sincronizações (JSON ou ?format=csv)', resp: '200 OK (JSON / CSV)' },
                { method: 'GET', path: '/api/sync/history/export', auth: 'Público / Scoped', desc: 'Download direto de relatório CSV RFC 4180 para análise externa', resp: '200 text/csv' },
                { method: 'GET', path: '/api/telemetry/throughput', auth: 'Público', desc: 'Série de throughput dos últimos 60m e tendências de 15m', resp: '200 OK (Metrics Series)' },
                { method: 'GET', path: '/api/realtime/stream', auth: 'Query token/apiKey', desc: 'Streaming SSE contínuo de eventos do mundo e avisos globais', resp: '200 text/event-stream' },
                { method: 'POST', path: '/api/realtime/broadcast', auth: 'Bearer / x-api-key', desc: 'Publicação de evento em tempo real para os clientes conectados', resp: '200 OK (Delivered Count)' },
                { method: 'GET', path: '/api/game/characters', auth: 'Público / Scoped', desc: 'Listagem de personagens, status, ouro, inventário e posições', resp: '200 OK (Characters Array)' },
                { method: 'GET', path: '/api/openapi.json', auth: 'Público (CORS)', desc: 'Especificação OpenAPI 3.1.0 completa em JSON (v2.9.0)', resp: '200 application/json' },
                { method: 'GET', path: '/source-ao-sdk.d.ts', auth: 'Público (CORS)', desc: 'Definições completas TypeScript para IDE e autocomplete', resp: '200 text/plain' },
              ].map((row, i) => (
                <tr key={i} className="hover:bg-slate-800/40">
                  <td className="p-2.5 font-mono">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        row.method === 'POST'
                          ? 'bg-amber-950 text-amber-400 border border-amber-800'
                          : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                      }`}
                    >
                      {row.method}
                    </span>
                  </td>
                  <td className="p-2.5 font-mono text-cyan-300 font-medium">{row.path}</td>
                  <td className="p-2.5 text-slate-400 text-[11px]">{row.auth}</td>
                  <td className="p-2.5 text-slate-300">{row.desc}</td>
                  <td className="p-2.5 text-slate-400 font-mono text-[11px]">{row.resp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Raw Contract Code Viewer */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-2">
            <span className="text-xs font-semibold text-white">Visualizador do Código do Contrato:</span>
            <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800">
              <button
                onClick={() => setFormat('json')}
                className={`px-2.5 py-1 text-xs rounded-md transition ${
                  format === 'json' ? 'bg-cyan-500/20 text-cyan-300 font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                OpenAPI JSON
              </button>
              <button
                onClick={() => setFormat('yaml')}
                className={`px-2.5 py-1 text-xs rounded-md transition ${
                  format === 'yaml' ? 'bg-cyan-500/20 text-cyan-300 font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                OpenAPI YAML
              </button>
              <button
                onClick={() => setFormat('typescript')}
                className={`px-2.5 py-1 text-xs rounded-md transition ${
                  format === 'typescript' ? 'bg-cyan-500/20 text-cyan-300 font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                TypeScript SDK (.d.ts)
              </button>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => {
                const text = format === 'json' ? openApiJsonString : format === 'yaml' ? yamlText : SOURCE_AO_SDK_D_TS;
                copyToClipboard(text, 'contractCode');
              }}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center space-x-1 transition"
            >
              {copiedKey === 'contractCode' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'contractCode' ? 'Copiado!' : 'Copiar Código'}</span>
            </button>
          </div>
        </div>

        <div className="bg-slate-950 rounded-lg p-3 max-h-96 overflow-y-auto font-mono text-xs text-slate-300">
          <pre className="whitespace-pre-wrap">
            {format === 'json' ? openApiJsonString : format === 'yaml' ? yamlText : SOURCE_AO_SDK_D_TS}
          </pre>
        </div>
      </div>
    </div>
  );
}
