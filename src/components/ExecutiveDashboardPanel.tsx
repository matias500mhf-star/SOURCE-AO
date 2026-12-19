/**
 * Executive Commercial Dashboard for Source AO by HMATIAS
 * Live KPIs in Kz, RFQ -> Proposal -> PO conversion funnel, 3-Way Matching & CSV/PDF exports.
 */

import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { exportAllOrdersSummaryPdf } from '../utils/pdfReceipt.ts';

interface ExecutiveAnalytics {
  generated_at: string;
  rfqs: {
    total: number;
    with_proposals: number;
    awarded: number;
    active: number;
    conversion_to_proposal_pct: number;
    conversion_to_po_pct: number;
  };
  financials: {
    currency: string;
    total_quoted_kz: number;
    total_po_kz: number;
    avg_po_kz: number;
    approved_3way_kz: number;
    discrepancy_3way_kz: number;
  };
  purchase_orders: {
    total: number;
    delivered: number;
    in_transit: number;
    preparing: number;
    pending_3way: number;
    discrepancy_3way: number;
    approved_3way: number;
    by_status: Record<string, number>;
  };
  partners: {
    total: number;
    received: number;
    under_review: number;
    approved: number;
    rejected: number;
  };
  forms: {
    total: number;
    converted_to_rfq: number;
  };
  funnel: Array<{ stage: string; count: number }>;
}

export default function ExecutiveDashboardPanel({
  lang,
  rfqList,
}: {
  lang: 'pt' | 'en';
  rfqList: any[];
}) {
  const en = lang === 'en';
  const [data, setData] = useState<ExecutiveAnalytics | null>(null);
  const [loading, setLoading] = useState(false);

  const loadAnalytics = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/analytics/executive');
      if (res.ok) {
        setData(await res.json());
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, [rfqList.length]);

  useEffect(() => {
    const relevantEvents = new Set([
      'new_sourcing_request',
      'sourcing_request_updated',
      'purchase_order_created',
      'purchase_order_updated',
      'new_partner_application',
      'partner_application_updated',
      'new_form_submission',
    ]);
    const es = new EventSource('/api/realtime/stream');
    es.onmessage = (evt) => {
      try {
        const packet = JSON.parse(evt.data);
        if (packet?.event && relevantEvents.has(packet.event)) {
          loadAnalytics();
        }
      } catch {
        // ignore non-JSON frames
      }
    };
    return () => {
      es.close();
    };
  }, []);

  const formatKz = (val = 0) => `${Number(val).toLocaleString('pt-PT')} Kz`;

  const funnelColors = ['#06b6d4', '#6366f1', '#f59e0b', '#10b981'];
  const funnelData = (data?.funnel || []).map((f) => ({
    ...f,
    label: en
      ? f.stage
          .replace('Propostas', 'Proposals')
          .replace('Adjudicadas', 'Awarded')
          .replace('POs Emitidas', 'POs Issued')
      : f.stage,
  }));

  const threeWayData = data
    ? [
        { name: en ? 'Approved' : 'Aprovadas', count: data.purchase_orders.approved_3way, color: '#10b981' },
        { name: en ? 'Pending' : 'Pendentes', count: data.purchase_orders.pending_3way, color: '#f59e0b' },
        { name: en ? 'Discrepancy' : 'Divergência', count: data.purchase_orders.discrepancy_3way, color: '#f43f5e' },
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* Header & Exports */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-slate-800 rounded-xl p-4">
        <div>
          <h3 className="font-semibold text-white text-sm flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <span>
              {en
                ? 'Executive Commercial Dashboard (AOA / Kz)'
                : 'Painel Executivo Comercial (AOA / Kz)'}
            </span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {en
              ? 'Live conversion funnel from RFQ to Purchase Order, committed value, and 3-Way Matching health.'
              : 'Funil comercial em tempo real de RFQ até Ordem de Compra, valores em Kz e alertas 3-Way Matching.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/sourcing-requests/export"
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400" />
            <span>{en ? 'RFQs CSV' : 'Exportar RFQs (CSV)'}</span>
          </a>
          <a
            href="/api/purchase-orders/export"
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>{en ? 'POs CSV' : 'Exportar POs (CSV)'}</span>
          </a>
          <a
            href="/api/partner-applications/export"
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
            <span>{en ? 'Partners CSV' : 'Parceiros (CSV)'}</span>
          </a>
          {rfqList.length > 0 && (
            <button
              type="button"
              onClick={() => exportAllOrdersSummaryPdf(rfqList)}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{en ? 'RFQs PDF' : 'RFQs (PDF)'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadAnalytics}
            disabled={loading}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            title={en ? 'Refresh metrics' : 'Atualizar métricas'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            {en ? 'Quoted Pipeline' : 'Propostas Emitidas'}
          </div>
          <div className="font-mono text-xl font-bold text-cyan-300 tabular-nums">
            {formatKz(data?.financials.total_quoted_kz)}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {data?.rfqs.with_proposals ?? 0} / {data?.rfqs.total ?? 0} RFQs ({data?.rfqs.conversion_to_proposal_pct ?? 0}%)
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            {en ? 'Issued PO Value' : 'Ordens de Compra Emitidas'}
          </div>
          <div className="font-mono text-xl font-bold text-emerald-400 tabular-nums">
            {formatKz(data?.financials.total_po_kz)}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {data?.purchase_orders.total ?? 0} POs · {en ? 'Avg' : 'Média'} {formatKz(data?.financials.avg_po_kz)}
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            {en ? 'RFQ -> PO Conversion' : 'Conversão RFQ → PO'}
          </div>
          <div className="font-mono text-xl font-bold text-amber-400 tabular-nums">
            {data?.rfqs.conversion_to_po_pct ?? 0}%
          </div>
          <div className="text-xs text-slate-400 tabular-nums">
            {data?.rfqs.awarded ?? 0} {en ? 'awarded' : 'adjudicadas'} · {data?.rfqs.active ?? 0} {en ? 'in progress' : 'em curso'}
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            3-Way Matching
          </div>
          <div className="flex items-center gap-3 pt-0.5">
            <span className="font-mono text-lg font-bold text-emerald-400 tabular-nums inline-flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" />
              {data?.purchase_orders.approved_3way ?? 0}
            </span>
            <span className="font-mono text-lg font-bold text-rose-400 tabular-nums inline-flex items-center gap-1">
              <AlertTriangle className="w-4 h-4" />
              {data?.purchase_orders.discrepancy_3way ?? 0}
            </span>
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {data?.purchase_orders.pending_3way ?? 0} {en ? 'pending' : 'pendentes'} · {en ? 'Risk' : 'Risco'}: {formatKz(data?.financials.discrepancy_3way_kz)}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="text-xs font-semibold text-white">
            {en ? 'Commercial Funnel (RFQ → Proposal → PO)' : 'Funil Comercial (RFQ → Proposta → PO)'}
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnelData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {funnelData.map((_, i) => (
                    <Cell key={i} fill={funnelColors[i % funnelColors.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="text-xs font-semibold text-white">
            {en ? '3-Way Matching & Partner Network' : 'Estado 3-Way Matching & Rede de Parceiros'}
          </div>
          <div className="h-36 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={threeWayData} layout="vertical" margin={{ top: 4, right: 18, left: 12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis type="number" allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <YAxis type="category" dataKey="name" stroke="#94a3b8" fontSize={11} width={78} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                  {threeWayData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-3 border-t border-slate-800 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="font-mono font-bold text-white tabular-nums">{data?.partners.total ?? 0}</div>
              <div className="text-[10px] text-slate-400">{en ? 'Partners' : 'Parceiros'}</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="font-mono font-bold text-emerald-400 tabular-nums">{data?.partners.approved ?? 0}</div>
              <div className="text-[10px] text-slate-400">{en ? 'Approved' : 'Aprovados'}</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
              <div className="font-mono font-bold text-cyan-400 tabular-nums">{data?.forms.converted_to_rfq ?? 0}/{data?.forms.total ?? 0}</div>
              <div className="text-[10px] text-slate-400">{en ? 'Forms->RFQ' : 'Forms→RFQ'}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
