/**
 * Internal Management Panel for Partner Applications & Purchase Orders (PO)
 * Includes full 3-Way Matching (PO vs Delivery Note vs Invoice), discrepancy alerts,
 * direct clickable tracking links, CSV exports, PDF receipts & WhatsApp/Email handoff.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Link2,
  Mail,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  exportPartnerApplicationPdf,
  exportPurchaseOrderPdf,
  PdfThreeWayMatch,
} from '../utils/pdfReceipt.ts';

interface PartnerApplication {
  id: string;
  reference: string;
  companyName: string;
  registrationNumber: string;
  partnerType: string;
  countryCode: string;
  locality?: string;
  website?: string;
  contactName?: string;
  contactRole?: string;
  email?: string;
  whatsapp?: string;
  note?: string;
  capabilities: string[];
  status: 'received' | 'under_review' | 'approved' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

interface PurchaseOrder {
  id: string;
  po_code: string;
  client_token: string;
  rfq_reference?: string;
  supplier_name: string;
  location: string;
  tracking_status: 'PO_EMITIDA' | 'CONFIRMADA' | 'EM_PREPARACAO' | 'EM_TRANSITO' | 'DESEMBARACO' | 'ENTREGUE' | 'CANCELADA';
  three_way_match_status: 'PENDENTE' | 'DIVERGENCIA' | 'APROVADO';
  three_way_match?: PdfThreeWayMatch;
  estimated_delivery: string;
  total_kz?: number;
  items: Array<{ name: string; quantity: number | string; unit?: string }>;
  notes?: string;
  created_at: string;
  updated_at: string;
}

const WHATSAPP_BASE = 'https://wa.me/244948806673?text=';
const COMMERCIAL_EMAIL = 'geral@comercialhmatiasps.com';

export default function PartnersAndPoPanel({
  lang,
  copyToClipboard,
  copiedKey,
}: {
  lang: 'pt' | 'en';
  copyToClipboard: (text: string, id: string) => void;
  copiedKey: string | null;
}) {
  const en = lang === 'en';
  const [partners, setPartners] = useState<PartnerApplication[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Filters
  const [poSearch, setPoSearch] = useState('');
  const [poMatchFilter, setPoMatchFilter] = useState<'ALL' | 'PENDENTE' | 'DIVERGENCIA' | 'APROVADO'>('ALL');
  const [partnerSearch, setPartnerSearch] = useState('');
  const [partnerStatusFilter, setPartnerStatusFilter] = useState<'ALL' | 'received' | 'under_review' | 'approved' | 'rejected'>('ALL');

  // Quick Create PO state
  const [showCreatePo, setShowCreatePo] = useState(false);
  const [poSupplier, setPoSupplier] = useState('HMATIAS Supply & Parceiros Angola');
  const [poLocation, setPoLocation] = useState('Viana, Luanda');
  const [poRfqRef, setPoRfqRef] = useState('');
  const [poItemName, setPoItemName] = useState('');
  const [poItemQty, setPoItemQty] = useState('1');
  const [poTotalKz, setPoTotalKz] = useState('150000');
  const [poDeliveryDate, setPoDeliveryDate] = useState(
    new Date(Date.now() + 86400000 * 4).toISOString().slice(0, 10)
  );
  const [creatingPo, setCreatingPo] = useState(false);

  // 3-Way Matching Drawer State
  const [editing3WayId, setEditing3WayId] = useState<string | null>(null);
  const [twPoAmount, setTwPoAmount] = useState('');
  const [twGrRef, setTwGrRef] = useState('');
  const [twGrDate, setTwGrDate] = useState('');
  const [twQtyOk, setTwQtyOk] = useState(true);
  const [twInvRef, setTwInvRef] = useState('');
  const [twInvDate, setTwInvDate] = useState('');
  const [twInvAmount, setTwInvAmount] = useState('');
  const [twNote, setTwNote] = useState('');
  const [saving3Way, setSaving3Way] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [pRes, poRes] = await Promise.all([
        fetch('/api/partner-applications'),
        fetch('/api/purchase-orders'),
      ]);
      if (pRes.ok) {
        const pd = await pRes.json();
        setPartners(pd.applications || []);
      }
      if (poRes.ok) {
        const pod = await poRes.json();
        setPurchaseOrders(pod.purchase_orders || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const relevantEvents = new Set([
      'purchase_order_created',
      'purchase_order_updated',
      'new_partner_application',
      'partner_application_updated',
    ]);
    const es = new EventSource('/api/realtime/stream');
    es.onmessage = (evt) => {
      try {
        const packet = JSON.parse(evt.data);
        if (packet?.event && relevantEvents.has(packet.event)) {
          loadAll();
        }
      } catch {
        // ignore non-JSON frames
      }
    };
    return () => {
      es.close();
    };
  }, []);

  const open3WayEditor = (po: PurchaseOrder) => {
    if (editing3WayId === po.id) {
      setEditing3WayId(null);
      return;
    }
    const tw = po.three_way_match || {};
    setEditing3WayId(po.id);
    setTwPoAmount(String(tw.po_amount_kz ?? po.total_kz ?? ''));
    setTwGrRef(tw.delivery_note_ref || '');
    setTwGrDate(tw.delivery_note_date || '');
    setTwQtyOk(tw.delivery_qty_ok !== false);
    setTwInvRef(tw.invoice_ref || '');
    setTwInvDate(tw.invoice_date || '');
    setTwInvAmount(tw.invoice_amount_kz !== undefined ? String(tw.invoice_amount_kz) : '');
    setTwNote(tw.audit_note || '');
  };

  const handleSave3Way = async (po: PurchaseOrder) => {
    setSaving3Way(true);
    setFeedback(null);
    try {
      const payload = {
        three_way_match: {
          po_amount_kz: twPoAmount !== '' ? Number(twPoAmount) : po.total_kz,
          delivery_note_ref: twGrRef.trim() || undefined,
          delivery_note_date: twGrDate || undefined,
          delivery_qty_ok: twQtyOk,
          invoice_ref: twInvRef.trim() || undefined,
          invoice_date: twInvDate || undefined,
          invoice_amount_kz: twInvAmount !== '' ? Number(twInvAmount) : undefined,
          audit_note: twNote.trim() || undefined,
        },
      };
      const res = await fetch(`/api/purchase-orders/${encodeURIComponent(po.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        setFeedback(
          en
            ? `3-Way Matching saved for ${po.po_code}: ${data.purchase_order?.three_way_match_status}`
            : `Conferência 3-Way guardada para ${po.po_code}: ${data.purchase_order?.three_way_match_status}`
        );
        setEditing3WayId(null);
        await loadAll();
      }
    } finally {
      setSaving3Way(false);
    }
  };

  const handleUpdatePartnerStatus = async (id: string, status: PartnerApplication['status']) => {
    setFeedback(null);
    const res = await fetch(`/api/partner-applications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setFeedback(en ? 'Partner status updated.' : 'Estado da candidatura atualizado.');
      await loadAll();
    }
  };

  const handleUpdatePo = async (id: string, patch: Partial<PurchaseOrder>) => {
    setFeedback(null);
    const res = await fetch(`/api/purchase-orders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      setFeedback(en ? 'Purchase order updated.' : 'Ordem de compra atualizada.');
      await loadAll();
    }
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poSupplier.trim()) return;
    setCreatingPo(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/purchase-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplier_name: poSupplier.trim(),
          location: poLocation.trim() || 'Luanda',
          rfq_reference: poRfqRef.trim() || undefined,
          estimated_delivery: poDeliveryDate,
          total_kz: Number(poTotalKz) || undefined,
          items: poItemName.trim()
            ? [{ name: poItemName.trim(), quantity: Number(poItemQty) || 1, unit: 'unid.' }]
            : [],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setFeedback(
          en
            ? `Purchase order ${data.purchase_order?.po_code} issued.`
            : `Ordem de Compra ${data.purchase_order?.po_code} emitida.`
        );
        setPoItemName('');
        setPoRfqRef('');
        setShowCreatePo(false);
        await loadAll();
      }
    } finally {
      setCreatingPo(false);
    }
  };

  const buildPoDirectUrl = (po: PurchaseOrder) =>
    `${window.location.origin}/?preview=portal&po=${encodeURIComponent(po.po_code)}&token=${encodeURIComponent(po.client_token)}`;

  const buildPoSummary = (po: PurchaseOrder) =>
    [
      `HMATIAS Source AO · ${en ? 'Purchase Order' : 'Ordem de Compra'}`,
      `${en ? 'Code' : 'Código'}: ${po.po_code}`,
      po.rfq_reference ? `RFQ: ${po.rfq_reference}` : '',
      `${en ? 'Supplier' : 'Fornecedor'}: ${po.supplier_name}`,
      `${en ? 'Location' : 'Local'}: ${po.location}`,
      `${en ? 'Status' : 'Estado'}: ${po.tracking_status}`,
      `3-Way Matching: ${po.three_way_match_status}`,
      `${en ? 'Est. Delivery' : 'Entrega Prev.'}: ${po.estimated_delivery}`,
      po.total_kz ? `Total: ${Number(po.total_kz).toLocaleString('pt-PT')} Kz` : '',
      `${en ? 'Direct Tracking Link' : 'Link Direto de Rastreio'}: ${buildPoDirectUrl(po)}`,
    ]
      .filter(Boolean)
      .join('\n');

  const buildPartnerSummary = (p: PartnerApplication) =>
    [
      `HMATIAS Source AO · ${en ? 'Partner Application' : 'Candidatura de Parceiro'}`,
      `${en ? 'Ref' : 'Referência'}: ${p.reference}`,
      `${en ? 'Company' : 'Empresa'}: ${p.companyName}`,
      `NIF: ${p.registrationNumber}`,
      `${en ? 'Status' : 'Estado'}: ${p.status}`,
      `${en ? 'Capabilities' : 'Capacidades'}: ${(p.capabilities || []).join(', ')}`,
      `${en ? 'Contact' : 'Contacto'}: ${p.email || '-'} | ${p.whatsapp || '-'}`,
    ].join('\n');

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800 text-xs text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Purchase Orders Section */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white text-sm flex items-center space-x-2">
              <Package className="w-4 h-4 text-cyan-400" />
              <span>
                {en ? 'Purchase Orders & 3-Way Matching' : 'Ordens de Compra (PO) & Conferência 3-Way Matching'} ({purchaseOrders.length})
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {en
                ? 'Verify PO vs Delivery Note vs Invoice, manage status, and share direct client tracking links.'
                : 'Confira PO vs Guia de Entrega vs Fatura, atualize estados e partilhe links diretos de rastreio.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/purchase-orders/export"
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>CSV</span>
            </a>
            <button
              type="button"
              onClick={() => setShowCreatePo((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center space-x-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{en ? 'New PO' : 'Emitir PO'}</span>
            </button>
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              title={en ? 'Refresh' : 'Atualizar'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {showCreatePo && (
          <form onSubmit={handleCreatePo} className="p-4 rounded-lg bg-slate-950 border border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <input
              type="text"
              required
              value={poSupplier}
              onChange={(e) => setPoSupplier(e.target.value)}
              placeholder={en ? 'Supplier name *' : 'Fornecedor *'}
              className="bg-slate-900 border border-slate-700 px-3 py-2 rounded-lg text-white"
            />
            <input
              type="text"
              value={poLocation}
              onChange={(e) => setPoLocation(e.target.value)}
              placeholder={en ? 'Delivery location' : 'Local de entrega'}
              className="bg-slate-900 border border-slate-700 px-3 py-2 rounded-lg text-white"
            />
            <input
              type="text"
              value={poRfqRef}
              onChange={(e) => setPoRfqRef(e.target.value)}
              placeholder={en ? 'Linked RFQ (optional)' : 'RFQ associada (opcional)'}
              className="bg-slate-900 border border-slate-700 px-3 py-2 rounded-lg text-white font-mono"
            />
            <input
              type="text"
              value={poItemName}
              onChange={(e) => setPoItemName(e.target.value)}
              placeholder={en ? 'Main item description' : 'Item / material principal'}
              className="bg-slate-900 border border-slate-700 px-3 py-2 rounded-lg text-white"
            />
            <div className="flex gap-2">
              <input
                type="number"
                value={poItemQty}
                onChange={(e) => setPoItemQty(e.target.value)}
                placeholder="Qtd"
                className="w-20 bg-slate-900 border border-slate-700 px-2.5 py-2 rounded-lg text-white tabular-nums"
              />
              <input
                type="number"
                value={poTotalKz}
                onChange={(e) => setPoTotalKz(e.target.value)}
                placeholder="Total Kz"
                className="flex-1 bg-slate-900 border border-slate-700 px-2.5 py-2 rounded-lg text-white font-mono tabular-nums"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="date"
                value={poDeliveryDate}
                onChange={(e) => setPoDeliveryDate(e.target.value)}
                className="flex-1 bg-slate-900 border border-slate-700 px-2.5 py-2 rounded-lg text-white"
              />
              <button
                type="submit"
                disabled={creatingPo}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold whitespace-nowrap"
              >
                {creatingPo ? '...' : en ? 'Create' : 'Criar'}
              </button>
            </div>
          </form>
        )}

        {/* PO Search & 3-Way Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={poSearch}
              onChange={(e) => setPoSearch(e.target.value)}
              placeholder={en ? 'Search PO code, RFQ, supplier, location...' : 'Pesquisar PO, RFQ, fornecedor ou local...'}
              className="w-full bg-slate-950 border border-slate-700 pl-8 pr-3 py-1.5 rounded-lg text-xs text-white placeholder-slate-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(['ALL', 'PENDENTE', 'DIVERGENCIA', 'APROVADO'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setPoMatchFilter(status)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                  poMatchFilter === status
                    ? 'bg-cyan-600/20 border-cyan-500 text-cyan-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {status === 'ALL'
                  ? en ? 'All' : 'Todos'
                  : status === 'PENDENTE'
                  ? en ? 'Pending' : 'Pendente'
                  : status === 'DIVERGENCIA'
                  ? en ? 'Discrepancy' : 'Divergência'
                  : en ? 'Approved' : 'Aprovado'}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {(() => {
            const q = poSearch.trim().toLowerCase();
            const filteredPos = purchaseOrders.filter((po) => {
              if (poMatchFilter !== 'ALL' && po.three_way_match_status !== poMatchFilter) return false;
              if (!q) return true;
              return (
                po.po_code.toLowerCase().includes(q) ||
                (po.rfq_reference || '').toLowerCase().includes(q) ||
                po.supplier_name.toLowerCase().includes(q) ||
                po.location.toLowerCase().includes(q)
              );
            });
            if (filteredPos.length === 0) {
              return (
                <div className="py-8 text-center text-xs text-slate-500">
                  {purchaseOrders.length === 0
                    ? en ? 'No purchase orders yet.' : 'Ainda não existem Ordens de Compra.'
                    : en ? 'No purchase orders match the selected filter.' : 'Nenhuma PO corresponde ao filtro selecionado.'}
                </div>
              );
            }
            return filteredPos.map((po) => {
              const summary = buildPoSummary(po);
              const directUrl = buildPoDirectUrl(po);
              const tw = po.three_way_match;
              const alerts = tw?.alerts || [];
              const isEditing3Way = editing3WayId === po.id;
              return (
                <div key={po.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-white text-sm tabular-nums">{po.po_code}</span>
                      {po.rfq_reference && (
                        <span className="text-[11px] font-mono text-amber-400">({po.rfq_reference})</span>
                      )}
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-300">{po.supplier_name}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={po.tracking_status}
                        onChange={(e) => handleUpdatePo(po.id, { tracking_status: e.target.value as PurchaseOrder['tracking_status'] })}
                        className="bg-slate-900 border border-slate-700 px-2 py-1 rounded text-[11px] text-cyan-300 font-mono"
                      >
                        <option value="PO_EMITIDA">PO_EMITIDA</option>
                        <option value="CONFIRMADA">CONFIRMADA</option>
                        <option value="EM_PREPARACAO">EM_PREPARACAO</option>
                        <option value="EM_TRANSITO">EM_TRANSITO</option>
                        <option value="DESEMBARACO">DESEMBARACO</option>
                        <option value="ENTREGUE">ENTREGUE</option>
                        <option value="CANCELADA">CANCELADA</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => open3WayEditor(po)}
                        className={`px-2.5 py-1 rounded font-mono text-[11px] font-semibold border transition flex items-center gap-1 ${
                          po.three_way_match_status === 'APROVADO'
                            ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                            : po.three_way_match_status === 'DIVERGENCIA'
                            ? 'bg-rose-950/60 border-rose-700 text-rose-300'
                            : 'bg-amber-950/50 border-amber-700 text-amber-300'
                        }`}
                      >
                        {po.three_way_match_status === 'APROVADO' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        <span>3-Way: {po.three_way_match_status}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <div className="font-mono">
                      {po.location} · {en ? 'Est.' : 'Prev.'}: {po.estimated_delivery} · Token:{' '}
                      <span className="text-slate-200 select-all">{po.client_token}</span>
                    </div>
                    {po.total_kz ? (
                      <span className="font-mono font-bold text-emerald-400 tabular-nums">
                        {Number(po.total_kz).toLocaleString('pt-PT')} Kz
                      </span>
                    ) : null}
                  </div>

                  {/* Active 3-Way Alerts Summary */}
                  {!isEditing3Way && alerts.length > 0 && (
                    <div className="px-3 py-2 rounded-lg bg-rose-950/30 border border-rose-900/60 text-[11px] text-rose-300 flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
                      <span>{alerts.join(' · ')}</span>
                    </div>
                  )}

                  {/* Full 3-Way Matching Drawer */}
                  {isEditing3Way && (
                    <div className="p-3.5 rounded-lg bg-slate-900 border border-slate-700 space-y-3">
                      <div className="text-xs font-semibold text-white">
                        {en
                          ? '3-Way Matching Reconciliation (PO vs Delivery Note vs Invoice)'
                          : 'Conferência 3-Way Matching (PO vs Guia de Entrega vs Fatura)'}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="text-[10px] text-slate-400 block mb-0.5">
                            {en ? 'PO Amount (Kz)' : 'Valor da PO (Kz)'}
                          </label>
                          <input
                            type="number"
                            value={twPoAmount}
                            onChange={(e) => setTwPoAmount(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded text-white font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 block mb-0.5">
                            {en ? 'Delivery Note Ref (GR)' : 'N.º Guia de Entrega (GR)'}
                          </label>
                          <input
                            type="text"
                            value={twGrRef}
                            onChange={(e) => setTwGrRef(e.target.value)}
                            placeholder="GR-AO-2026-..."
                            className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 block mb-0.5">
                            {en ? 'GR Date' : 'Data da Guia'}
                          </label>
                          <input
                            type="date"
                            value={twGrDate}
                            onChange={(e) => setTwGrDate(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 block mb-0.5">
                            {en ? 'Invoice Ref' : 'N.º Fatura Fornecedor'}
                          </label>
                          <input
                            type="text"
                            value={twInvRef}
                            onChange={(e) => setTwInvRef(e.target.value)}
                            placeholder="FT-2026-..."
                            className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 block mb-0.5">
                            {en ? 'Invoice Date' : 'Data da Fatura'}
                          </label>
                          <input
                            type="date"
                            value={twInvDate}
                            onChange={(e) => setTwInvDate(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 block mb-0.5">
                            {en ? 'Invoice Amount (Kz)' : 'Valor Faturado (Kz)'}
                          </label>
                          <input
                            type="number"
                            value={twInvAmount}
                            onChange={(e) => setTwInvAmount(e.target.value)}
                            placeholder="185000"
                            className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded text-white font-mono tabular-nums"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={twQtyOk}
                            onChange={(e) => setTwQtyOk(e.target.checked)}
                            className="rounded border-slate-600"
                          />
                          <span>
                            {en
                              ? 'Received quantities match the Purchase Order'
                              : 'Quantidades recebidas conferem com a PO'}
                          </span>
                        </label>
                        {twPoAmount !== '' && twInvAmount !== '' && (
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              Math.abs(Number(twInvAmount) - Number(twPoAmount)) > 0.01
                                ? 'text-rose-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {en ? 'Variance' : 'Diferença'}:{' '}
                            {Number(twInvAmount) - Number(twPoAmount) > 0 ? '+' : ''}
                            {(Number(twInvAmount) - Number(twPoAmount)).toLocaleString('pt-PT')} Kz
                          </span>
                        )}
                      </div>

                      <input
                        type="text"
                        value={twNote}
                        onChange={(e) => setTwNote(e.target.value)}
                        placeholder={en ? 'Audit note / discrepancy explanation...' : 'Nota de auditoria / justificação de divergência...'}
                        className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded text-white text-xs"
                      />

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={saving3Way}
                          onClick={() => handleSave3Way(po)}
                          className="px-3.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold"
                        >
                          {saving3Way
                            ? en ? 'Saving...' : 'A guardar...'
                            : en ? 'Save & Evaluate 3-Way Match' : 'Guardar & Validar 3-Way'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing3WayId(null)}
                          className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                        >
                          {en ? 'Cancel' : 'Cancelar'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => exportPurchaseOrderPdf(po, lang)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(directUrl, `po_lnk_${po.id}`)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 flex items-center gap-1"
                    >
                      {copiedKey === `po_lnk_${po.id}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Link2 className="w-3 h-3" />}
                      <span>{copiedKey === `po_lnk_${po.id}` ? (en ? 'Link Copied' : 'Link Copiado') : (en ? 'Direct Link' : 'Link Direto')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(summary, `po_${po.id}`)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1"
                    >
                      {copiedKey === `po_${po.id}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === `po_${po.id}` ? (en ? 'Copied' : 'Copiado') : (en ? 'Copy Summary' : 'Copiar Resumo')}</span>
                    </button>
                    <a
                      href={`${WHATSAPP_BASE}${encodeURIComponent(summary)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800 text-emerald-300 flex items-center gap-1"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                    <a
                      href={`mailto:${COMMERCIAL_EMAIL}?subject=${encodeURIComponent(`HMATIAS ${po.po_code}`)}&body=${encodeURIComponent(summary)}`}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 flex items-center gap-1"
                    >
                      <Mail className="w-3 h-3" />
                      <span>E-mail</span>
                    </a>
                  </div>
                </div>
              );
            });
          })()}
        </div>
      </div>

      {/* Partner Applications Section */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-white text-sm flex items-center space-x-2">
              <Building2 className="w-4 h-4 text-amber-400" />
              <span>
                {en ? 'Partner & Supplier Applications' : 'Candidaturas de Parceiros & Fornecedores'} ({partners.length})
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {en
                ? 'Submissions received from /api/partner-applications with NIF duplicate detection.'
                : 'Candidaturas recebidas em /api/partner-applications com deteção de NIF duplicado.'}
            </p>
          </div>
          <a
            href="/api/partner-applications/export"
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
            <span>CSV</span>
          </a>
        </div>

        {/* Partner Search & Status Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={partnerSearch}
              onChange={(e) => setPartnerSearch(e.target.value)}
              placeholder={en ? 'Search company, NIF, reference or capability...' : 'Pesquisar empresa, NIF, referência ou capacidade...'}
              className="w-full bg-slate-950 border border-slate-700 pl-8 pr-3 py-1.5 rounded-lg text-xs text-white placeholder-slate-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(['ALL', 'received', 'under_review', 'approved', 'rejected'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setPartnerStatusFilter(status)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                  partnerStatusFilter === status
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {status === 'ALL'
                  ? en ? 'All' : 'Todas'
                  : status === 'received'
                  ? en ? 'Received' : 'Recebida'
                  : status === 'under_review'
                  ? en ? 'Review' : 'Em análise'
                  : status === 'approved'
                  ? en ? 'Approved' : 'Aprovada'
                  : en ? 'Rejected' : 'Recusada'}
              </button>
            ))}
          </div>
        </div>

        {(() => {
          const q = partnerSearch.trim().toLowerCase();
          const filteredPartners = partners.filter((p) => {
            if (partnerStatusFilter !== 'ALL' && p.status !== partnerStatusFilter) return false;
            if (!q) return true;
            return (
              p.companyName.toLowerCase().includes(q) ||
              p.registrationNumber.toLowerCase().includes(q) ||
              p.reference.toLowerCase().includes(q) ||
              (p.capabilities || []).some((c) => c.toLowerCase().includes(q))
            );
          });
          if (filteredPartners.length === 0) {
            return (
              <div className="py-8 text-center text-xs text-slate-500">
                {partners.length === 0
                  ? en
                    ? 'No partner applications yet. Submit one in the Portal Preview view.'
                    : 'Nenhuma candidatura de parceiro ainda. Submeta uma na Vista Portal.'
                  : en
                  ? 'No partner applications match the selected filter.'
                  : 'Nenhuma candidatura corresponde ao filtro selecionado.'}
              </div>
            );
          }
          return (
            <div className="space-y-3">
              {filteredPartners.map((p) => {
                const summary = buildPartnerSummary(p);
                return (
                <div key={p.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-amber-400">{p.reference}</span>
                      <span className="font-semibold text-white">{p.companyName}</span>
                      <span className="font-mono text-[11px] text-slate-400">NIF {p.registrationNumber}</span>
                    </div>
                    <select
                      value={p.status}
                      onChange={(e) => handleUpdatePartnerStatus(p.id, e.target.value as PartnerApplication['status'])}
                      className="bg-slate-900 border border-slate-700 px-2 py-1 rounded text-[11px] text-slate-200"
                    >
                      <option value="received">{en ? 'Received' : 'Recebida'}</option>
                      <option value="under_review">{en ? 'Under review' : 'Em análise'}</option>
                      <option value="approved">{en ? 'Approved' : 'Aprovada'}</option>
                      <option value="rejected">{en ? 'Rejected' : 'Recusada'}</option>
                    </select>
                  </div>

                  <div className="text-[11px] text-slate-400">
                    {p.partnerType} · {p.countryCode}{p.locality ? ` · ${p.locality}` : ''} · {p.email || '—'} · {p.whatsapp || '—'}
                  </div>

                  <div className="text-[11px] text-slate-300">
                    <strong className="text-slate-400">{en ? 'Capabilities' : 'Capacidades'}:</strong>{' '}
                    {(p.capabilities || []).join(', ') || '—'}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => exportPartnerApplicationPdf(p, lang)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(summary, `prt_${p.id}`)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1"
                    >
                      {copiedKey === `prt_${p.id}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === `prt_${p.id}` ? (en ? 'Copied' : 'Copiado') : (en ? 'Copy Summary' : 'Copiar Resumo')}</span>
                    </button>
                    <a
                      href={`${WHATSAPP_BASE}${encodeURIComponent(summary)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800 text-emerald-300 flex items-center gap-1"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                    <a
                      href={`mailto:${p.email || COMMERCIAL_EMAIL}?subject=${encodeURIComponent(`HMATIAS ${p.reference}`)}&body=${encodeURIComponent(summary)}`}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 flex items-center gap-1"
                    >
                      <Mail className="w-3 h-3" />
                      <span>E-mail</span>
                    </a>
                  </div>
                </div>
              );
            })}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
