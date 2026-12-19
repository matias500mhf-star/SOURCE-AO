/**
 * Client-Facing Portal Preview for Source AO by HMATIAS
 * Mirrors the final experience for https://comercialhmatiasps.com/source-ao/
 * Bilingual PT/EN, linked to live backend endpoints:
 * Search, Google Search Grounding, Commercial Order, RFQ & PO Tracking,
 * Proposal Approval -> PO Issuance, Partner Applications, PDF Receipts & Handoff.
 */

import React, { useState, useEffect } from 'react';
import {
  Search,
  Globe,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Copy,
  Check,
  MapPin,
  Building2,
  Clock,
  FileText,
  RefreshCw,
  ArrowLeft,
  ShieldCheck,
  Download,
  MessageCircle,
  Mail,
  PackageCheck,
  Handshake,
  Link2,
  AlertTriangle,
} from 'lucide-react';
import {
  exportOrderReceiptPdf,
  exportAllOrdersSummaryPdf,
  exportPurchaseOrderPdf,
  exportPartnerApplicationPdf,
  PdfPurchaseOrderRecord,
  PdfPartnerRecord,
} from '../utils/pdfReceipt.ts';

type Lang = 'pt' | 'en';

interface MatchItem {
  kind: string;
  score: number;
  status: string;
  item: {
    id: string;
    name: string;
    name_pt?: string;
    specification?: string;
    category: string;
  };
  supplier?: {
    name: string;
    location: string;
    province: string;
    phone: string;
    verified_at: string;
  };
}

interface SourcingRequest {
  id: string;
  reference: string;
  client_token?: string;
  status: string;
  status_path?: string;
  created_at: string;
  items: Array<{ name?: string; description?: string; quantity: number | string; unit?: string }>;
  delivery: { location: string; urgency: string; target_date?: string; notes?: string };
  contact: { name: string; company?: string; email?: string; phone?: string };
  timeline: Array<{ status: string; timestamp: string; title_pt: string; description_pt: string }>;
  proposals?: Array<{ supplier_name: string; total_kz: number; lead_time_days: number; issued_at?: string }>;
}

interface PortalPreviewViewProps {
  onSwitchToConsole: (targetTab?: 'sourcing_suite' | 'overview' | 'contract') => void;
  copyToClipboard: (text: string, id: string) => void;
  copiedKey: string | null;
}

const PO_STAGES = [
  'PO_EMITIDA',
  'CONFIRMADA',
  'EM_PREPARACAO',
  'EM_TRANSITO',
  'DESEMBARACO',
  'ENTREGUE',
] as const;

const PO_STAGE_LABELS: Record<string, { pt: string; en: string }> = {
  PO_EMITIDA: { pt: 'PO Emitida', en: 'PO Issued' },
  CONFIRMADA: { pt: 'Confirmada', en: 'Confirmed' },
  EM_PREPARACAO: { pt: 'Em Preparação', en: 'Preparing' },
  EM_TRANSITO: { pt: 'Em Trânsito', en: 'In Transit' },
  DESEMBARACO: { pt: 'Desembaraço', en: 'Customs' },
  ENTREGUE: { pt: 'Entregue', en: 'Delivered' },
};

const CAPABILITY_OPTIONS: Array<{ id: string; pt: string; en: string }> = [
  { id: 'industrial-supply', pt: 'Fornecimento industrial', en: 'Industrial supply' },
  { id: 'construction-materials', pt: 'Materiais de construção', en: 'Construction materials' },
  { id: 'hvac-maintenance', pt: 'AVAC e manutenção', en: 'HVAC & maintenance' },
  { id: 'ppe-safety', pt: 'Equipamentos e EPI', en: 'Safety & PPE' },
  { id: 'logistics', pt: 'Logística e transporte', en: 'Logistics & freight' },
  { id: 'import-export', pt: 'Importação / Exportação', en: 'Import / Export' },
];

const HMATIAS_WHATSAPP = '244948806673';
const HMATIAS_EMAIL = 'geral@comercialhmatiasps.com';

function buildWhatsappUrl(text: string): string {
  return `https://wa.me/${HMATIAS_WHATSAPP}?text=${encodeURIComponent(text)}`;
}

function buildMailtoUrl(subject: string, body: string, to?: string): string {
  return `mailto:${to || HMATIAS_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default function PortalPreviewView({
  onSwitchToConsole,
  copyToClipboard,
  copiedKey,
}: PortalPreviewViewProps) {
  // Language state persisted in localStorage
  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem('hmatias_lang');
      return saved === 'en' ? 'en' : 'pt';
    } catch {
      return 'pt';
    }
  });
  const en = lang === 'en';

  const switchLang = (next: Lang) => {
    setLang(next);
    try {
      localStorage.setItem('hmatias_lang', next);
    } catch {
      // ignore storage errors
    }
  };

  // Search & Grounding State
  const [searchQuery, setSearchQuery] = useState('cinta PP 9mm 1 rolo urgente');
  const [searchLocation, setSearchLocation] = useState('Luanda');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<any>(null);
  const [searchPlan, setSearchPlan] = useState<any>(null);
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingResult, setGroundingResult] = useState<any>(null);
  const [groundingError, setGroundingError] = useState<string | null>(null);

  // Pedido Comercial State (Real Registration)
  const [coName, setCoName] = useState('Henrique Fernandes Matias');
  const [coCompany, setCoCompany] = useState('Prestacao de Servicos e Construcao Civil');
  const [coEmail, setCoEmail] = useState(HMATIAS_EMAIL);
  const [coPhone, setCoPhone] = useState('+244948806673');
  const [coServiceArea, setCoServiceArea] = useState('Manutenção de instalações');
  const [coLocation, setCoLocation] = useState('Luanda');
  const [coNeededBy, setCoNeededBy] = useState('Esta semana');
  const [coDescription, setCoDescription] = useState('');
  const [coConsent, setCoConsent] = useState(false);
  const [coStep, setCoStep] = useState<'draft' | 'review' | 'confirmed'>('draft');
  const [coSubmitting, setCoSubmitting] = useState(false);
  const [coError, setCoError] = useState<string | null>(null);
  const [coConfirmation, setCoConfirmation] = useState<any>(null);

  // Tracking State (Dual Mode: RFQ / PO)
  const [trackMode, setTrackMode] = useState<'rfq' | 'po'>('rfq');
  const [recentOrders, setRecentOrders] = useState<SourcingRequest[]>([]);
  const [trackRefInput, setTrackRefInput] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<SourcingRequest | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Proposal Approval State
  const [approvingProposalIdx, setApprovingProposalIdx] = useState<number | null>(null);
  const [approvalMessage, setApprovalMessage] = useState<{
    poCode: string;
    token: string;
    rfqRef: string;
  } | null>(null);

  // PO Tracking State
  const [poCodeInput, setPoCodeInput] = useState('PO-AO-2026-0001');
  const [poTokenInput, setPoTokenInput] = useState('po_tok_hmatias_demo_2026');
  const [trackedPo, setTrackedPo] = useState<PdfPurchaseOrderRecord | null>(null);
  const [poLoading, setPoLoading] = useState(false);
  const [poError, setPoError] = useState<string | null>(null);

  // Partner / Supplier Application State
  const [pCompanyName, setPCompanyName] = useState('');
  const [pNif, setPNif] = useState('');
  const [pType, setPType] = useState('supplier');
  const [pCountry, setPCountry] = useState('AO');
  const [pLocality, setPLocality] = useState('Luanda');
  const [pWebsite, setPWebsite] = useState('');
  const [pContactName, setPContactName] = useState('');
  const [pEmail, setPEmail] = useState('');
  const [pWhatsapp, setPWhatsapp] = useState('');
  const [pCapabilities, setPCapabilities] = useState<string[]>(['industrial-supply']);
  const [pNote, setPNote] = useState('');
  const [pConsent, setPConsent] = useState(false);
  const [pHoneypot, setPHoneypot] = useState('');
  const [pSubmitting, setPSubmitting] = useState(false);
  const [pError, setPError] = useState<string | null>(null);
  const [pConfirmation, setPConfirmation] = useState<{
    reference: string;
    duplicate: boolean;
    application: PdfPartnerRecord;
  } | null>(null);

  useEffect(() => {
    runCatalogSearch('cinta PP 9mm 1 rolo urgente', 'Luanda');
    fetchRecentOrders();

    // Auto-open RFQ or PO directly from WhatsApp/Email URL deep links
    try {
      const params = new URLSearchParams(window.location.search);
      const deepPo = params.get('po');
      const deepToken = params.get('token');
      const deepTrack = params.get('track');
      if (deepPo) {
        setTrackMode('po');
        setPoCodeInput(deepPo);
        if (deepToken) {
          setPoTokenInput(deepToken);
          lookupPurchaseOrder(deepPo, deepToken);
        }
        setTimeout(() => {
          document.getElementById('acompanhar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 250);
      } else if (deepTrack) {
        setTrackMode('rfq');
        setTrackRefInput(deepTrack);
        fetch(`/api/sourcing-requests/${encodeURIComponent(deepTrack)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.request) setTrackedOrder(d.request);
          })
          .catch(() => {});
        setTimeout(() => {
          document.getElementById('acompanhar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 250);
      }
    } catch {
      // ignore URL parsing issues
    }
  }, []);

  const runCatalogSearch = async (overrideQ?: string, overrideLoc?: string) => {
    const q = (overrideQ ?? searchQuery).trim();
    const loc = (overrideLoc ?? searchLocation).trim() || 'Luanda';
    if (!q) return;
    setSearching(true);
    try {
      const [sRes, iRes] = await Promise.all([
        fetch(`/api/search?q=${encodeURIComponent(q)}&location=${encodeURIComponent(loc)}`),
        fetch(`/api/search-intelligence?q=${encodeURIComponent(q)}&location=${encodeURIComponent(loc)}`),
      ]);
      if (sRes.ok) setSearchResults(await sRes.json());
      if (iRes.ok) {
        const iData = await iRes.json();
        setSearchPlan(iData.plan || null);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSearching(false);
    }
  };

  const runWebGrounding = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setGroundingError(
        en
          ? 'Enter a product or service to search the live web.'
          : 'Indique um produto ou serviço para consultar a Web ao vivo.'
      );
      return;
    }
    setGroundingLoading(true);
    setGroundingError(null);
    try {
      const res = await fetch('/api/search/grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          location: searchLocation,
          serviceArea: coServiceArea,
        }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || !data.ok) {
        setGroundingError(data.error || (en ? `Web search failed (HTTP ${res.status}).` : `Falha na pesquisa Web (HTTP ${res.status}).`));
        setGroundingResult(null);
      } else {
        setGroundingResult(data);
      }
    } catch (e: any) {
      setGroundingError(e?.message || (en ? 'Network error querying Google Search.' : 'Erro de rede ao consultar Google Search.'));
      setGroundingResult(null);
    } finally {
      setGroundingLoading(false);
    }
  };

  const fetchRecentOrders = async () => {
    setLoadingOrders(true);
    try {
      const res = await fetch('/api/sourcing-requests');
      if (res.ok) {
        const data = await res.json();
        const list: SourcingRequest[] = data.requests || [];
        setRecentOrders(list);
        if (!trackedOrder && list.length > 0) {
          setTrackedOrder(list[0]);
          setTrackRefInput(list[0].reference);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingOrders(false);
    }
  };

  const handleTrackLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const term = trackRefInput.trim().toLowerCase();
    setTrackError(null);
    setApprovalMessage(null);
    if (!term) {
      setTrackError(
        en
          ? 'Enter the reference code (e.g. RFQ-AO-2026-0043).'
          : 'Introduza o número de referência (ex.: RFQ-AO-2026-0043).'
      );
      return;
    }
    const found = recentOrders.find(
      (r) => r.reference.toLowerCase() === term || r.id.toLowerCase() === term
    );
    if (found) {
      setTrackedOrder(found);
      return;
    }
    try {
      const res = await fetch(`/api/sourcing-requests/${encodeURIComponent(trackRefInput.trim())}`);
      if (res.ok) {
        const data = await res.json();
        if (data.request) {
          setTrackedOrder(data.request);
          return;
        }
      }
      setTrackError(
        en
          ? 'Reference not found. Check the code issued after order confirmation.'
          : 'Referência não encontrada. Verifique o código emitido após confirmação do pedido.'
      );
    } catch {
      setTrackError(
        en
          ? 'Could not look up this reference right now.'
          : 'Não foi possível consultar a referência neste momento.'
      );
    }
  };

  const lookupPurchaseOrder = async (codeOverride?: string, tokenOverride?: string) => {
    const code = (codeOverride ?? poCodeInput).trim();
    const token = (tokenOverride ?? poTokenInput).trim();
    setPoError(null);
    if (!code || !token) {
      setPoError(
        en
          ? 'Provide both the PO code and private tracking token.'
          : 'Indique o código da PO e o token privado de acompanhamento.'
      );
      return;
    }
    setPoLoading(true);
    try {
      const res = await fetch(
        `/api/purchase-orders/${encodeURIComponent(code)}?token=${encodeURIComponent(token)}`
      );
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || !data.ok || !data.purchase_order) {
        setTrackedPo(null);
        setPoError(
          res.status === 403
            ? en
              ? 'Invalid private token for this Purchase Order.'
              : 'Token privado inválido para esta Ordem de Compra.'
            : data.error ||
              (en ? 'Purchase Order not found.' : 'Ordem de Compra não encontrada.')
        );
        return;
      }
      setTrackedPo(data.purchase_order);
    } catch {
      setPoError(
        en
          ? 'Network error retrieving Purchase Order status.'
          : 'Erro de rede ao consultar o estado da Ordem de Compra.'
      );
    } finally {
      setPoLoading(false);
    }
  };

  const handleTrackPoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lookupPurchaseOrder();
  };

  const handleApproveProposal = async (proposalIndex: number) => {
    if (!trackedOrder) return;
    setApprovingProposalIdx(proposalIndex);
    setTrackError(null);
    try {
      const res = await fetch(
        `/api/sourcing-requests/${encodeURIComponent(trackedOrder.id)}/approve-proposal`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proposalIndex }),
        }
      );
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || !data.ok) {
        setTrackError(
          data.error ||
            (en ? 'Could not approve proposal.' : 'Não foi possível aprovar a proposta.')
        );
        return;
      }
      if (data.request) {
        setTrackedOrder(data.request);
      }
      if (data.purchase_order) {
        const po = data.purchase_order;
        setApprovalMessage({
          poCode: po.po_code,
          token: po.client_token || '',
          rfqRef: trackedOrder.reference,
        });
        setPoCodeInput(po.po_code);
        if (po.client_token) {
          setPoTokenInput(po.client_token);
        }
        setTrackedPo({ ...po, client_token: undefined });
      }
      await fetchRecentOrders();
    } catch (e: any) {
      setTrackError(e?.message || (en ? 'Network error approving proposal.' : 'Erro de rede ao aprovar proposta.'));
    } finally {
      setApprovingProposalIdx(null);
    }
  };

  const handlePrepareOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setCoError(null);
    if (!coName.trim() || !coPhone.trim() || !coServiceArea.trim() || !coLocation.trim() || !coDescription.trim()) {
      setCoError(
        en
          ? 'Please complete all required fields: Name, Phone / WhatsApp, Service Area, Delivery Location and Order Description.'
          : 'Preencha todos os campos obrigatórios: Nome, Telefone / WhatsApp, Área de serviço, Local da obra / entrega e Descrição do pedido.'
      );
      return;
    }
    if (!coConsent) {
      setCoError(
        en
          ? 'Please authorize HMATIAS to register this order under the Privacy Policy.'
          : 'Autorize a HMATIAS a registar este pedido nos termos da Política de Privacidade.'
      );
      return;
    }
    if (/(iban\b|ao06\d{4}|palavra[- ]?passe|password\s*[:=]|pin\s*[:=])/i.test(coDescription)) {
      setCoError(
        en
          ? 'Do not include passwords, banking details, or ID documents in the commercial order.'
          : 'Não inclua palavras-passe, dados bancários ou documentos de identificação no pedido.'
      );
      return;
    }
    setCoStep('review');
  };

  const handleConfirmOrder = async () => {
    setCoSubmitting(true);
    setCoError(null);
    try {
      const res = await fetch('/api/sourcing/commercial-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: coName.trim(),
          empresa: coCompany.trim(),
          email: coEmail.trim(),
          telefone: coPhone.trim(),
          area_servico: coServiceArea,
          local: coLocation.trim(),
          prazo: coNeededBy.trim(),
          descricao: coDescription.trim(),
          consent: coConsent,
          sourcePage: '/source-ao/preview',
          website: '',
        }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || !data.ok || !data.confirmed) {
        setCoError(data.error || (en ? `Order registration failed (HTTP ${res.status}).` : `Falha ao registar pedido (HTTP ${res.status}).`));
        return;
      }
      setCoConfirmation(data);
      setCoStep('confirmed');
      if (data.request) {
        setTrackedOrder(data.request);
        setTrackRefInput(data.reference);
        setTrackMode('rfq');
      }
      await fetchRecentOrders();
    } catch (e: any) {
      setCoError(e?.message || (en ? 'Network error registering commercial order.' : 'Erro de rede ao registar pedido comercial.'));
    } finally {
      setCoSubmitting(false);
    }
  };

  const toggleCapability = (capId: string) => {
    setPCapabilities((prev) =>
      prev.includes(capId) ? prev.filter((c) => c !== capId) : [...prev, capId]
    );
  };

  const handlePartnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPError(null);
    if (!pCompanyName.trim() || !pNif.trim()) {
      setPError(
        en
          ? 'Company name and NIF / Registration Number are required.'
          : 'Nome da empresa e NIF / Número de Registo são obrigatórios.'
      );
      return;
    }
    if (!pEmail.trim() && !pWhatsapp.trim()) {
      setPError(
        en
          ? 'Provide at least an email address or WhatsApp number.'
          : 'Indique pelo menos um e-mail ou contacto WhatsApp.'
      );
      return;
    }
    if (pCapabilities.length === 0) {
      setPError(
        en
          ? 'Select at least one commercial capability.'
          : 'Selecione pelo menos uma capacidade comercial.'
      );
      return;
    }
    if (!pConsent) {
      setPError(
        en
          ? 'Please accept the privacy consent to submit your application.'
          : 'Confirme o consentimento de privacidade para submeter a candidatura.'
      );
      return;
    }

    setPSubmitting(true);
    try {
      const res = await fetch('/api/partner-applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_name: pCompanyName.trim(),
          registration_number: pNif.trim(),
          partner_type: pType,
          country_code: pCountry,
          locality: pLocality.trim(),
          website: pWebsite.trim(),
          contact_name: pContactName.trim(),
          email: pEmail.trim(),
          whatsapp: pWhatsapp.trim(),
          capabilities: pCapabilities,
          note: pNote.trim(),
          privacy_consent: pConsent,
          website_url: pHoneypot,
        }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || !data.ok) {
        setPError(
          data.error ||
            (en ? `Partner submission failed (HTTP ${res.status}).` : `Falha ao submeter candidatura (HTTP ${res.status}).`)
        );
        return;
      }
      setPConfirmation({
        reference: data.reference,
        duplicate: Boolean(data.duplicate),
        application: data.application,
      });
    } catch (err: any) {
      setPError(
        err?.message ||
          (en ? 'Network error submitting partner application.' : 'Erro de rede ao submeter candidatura.')
      );
    } finally {
      setPSubmitting(false);
    }
  };

  const buildOrderDirectUrl = (reference: string) =>
    `${window.location.origin}/?preview=portal&track=${encodeURIComponent(reference)}`;

  const buildPoDirectUrl = (poCode: string, token?: string) =>
    token
      ? `${window.location.origin}/?preview=portal&po=${encodeURIComponent(poCode)}&token=${encodeURIComponent(token)}`
      : `${window.location.origin}/?preview=portal&po=${encodeURIComponent(poCode)}`;

  const buildOrderSummary = (ord: {
    reference: string;
    formReference?: string;
    name?: string;
    company?: string;
    location?: string;
    status?: string;
    item?: string;
  }) => {
    const link = buildOrderDirectUrl(ord.reference);
    return en
      ? `HMATIAS Source AO · ${ord.reference}${ord.formReference ? ` (${ord.formReference})` : ''}\nClient: ${ord.name || '-'}${ord.company ? ` (${ord.company})` : ''}\nLocation: ${ord.location || '-'}\nStatus: ${ord.status || 'received'}\nItem: ${ord.item || 'Commercial Order'}\nTrack live: ${link}`
      : `HMATIAS Source AO · ${ord.reference}${ord.formReference ? ` (${ord.formReference})` : ''}\nCliente: ${ord.name || '-'}${ord.company ? ` (${ord.company})` : ''}\nLocal: ${ord.location || '-'}\nEstado: ${ord.status || 'received'}\nObjeto: ${ord.item || 'Pedido Comercial'}\nAcompanhar: ${link}`;
  };

  const buildPoSummary = (po: PdfPurchaseOrderRecord) => {
    const tokenForLink = po.po_code === poCodeInput.trim() ? poTokenInput.trim() : undefined;
    const link = buildPoDirectUrl(po.po_code, tokenForLink);
    return en
      ? `HMATIAS Source AO · ${po.po_code}\nSupplier: ${po.supplier_name}\nLocation: ${po.location}\nTracking: ${po.tracking_status}\n3-Way Matching: ${po.three_way_match_status}\nETA: ${po.estimated_delivery || '-'}${po.total_kz ? `\nTotal: ${Number(po.total_kz).toLocaleString('pt-PT')} Kz` : ''}\nTrack live: ${link}`
      : `HMATIAS Source AO · ${po.po_code}\nFornecedor: ${po.supplier_name}\nLocal: ${po.location}\nEstado: ${po.tracking_status}\n3-Way Matching: ${po.three_way_match_status}\nEntrega Est.: ${po.estimated_delivery || '-'}${po.total_kz ? `\nTotal: ${Number(po.total_kz).toLocaleString('pt-PT')} Kz` : ''}\nAcompanhar: ${link}`;
  };

  const buildPartnerSummary = (app: PdfPartnerRecord) => {
    return en
      ? `HMATIAS Partner Application · ${app.reference}\nCompany: ${app.companyName}\nNIF: ${app.registrationNumber}\nType: ${app.partnerType}\nLocation: ${app.countryCode} - ${app.locality || '-'}\nCapabilities: ${(app.capabilities || []).join(', ')}\nStatus: ${app.status}`
      : `HMATIAS Candidatura Parceiro · ${app.reference}\nEmpresa: ${app.companyName}\nNIF: ${app.registrationNumber}\nTipo: ${app.partnerType}\nLocal: ${app.countryCode} - ${app.locality || '-'}\nCapacidades: ${(app.capabilities || []).join(', ')}\nEstado: ${app.status}`;
  };

  const previewShareUrl = `${window.location.origin}/?preview=portal`;
  const activePoStageIdx = trackedPo ? PO_STAGES.indexOf(trackedPo.tracking_status as any) : -1;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones (Wordmark — Nav Links — Single Primary CTA) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <a
            href="#pesquisa"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            HMATIAS · Source AO
          </a>

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-600">
            <a href="#pesquisa" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {en ? 'Search' : 'Pesquisa'}
            </a>
            <a href="#pedido-comercial" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {en ? 'Commercial Order' : 'Pedido Comercial'}
            </a>
            <a href="#acompanhar" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {en ? 'Track RFQ & PO' : 'Acompanhar'}
            </a>
            <a href="#parceiros" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {en ? 'Partners' : 'Parceiros'}
            </a>
            <button
              type="button"
              onClick={() => onSwitchToConsole('sourcing_suite')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {en ? 'Console' : 'Consola API'}
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <a
              href="#pedido-comercial"
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {en ? 'Submit Order' : 'Submeter Pedido'}
            </a>
          </div>
        </div>
      </header>

      {/* Preview Control Strip (Below Header) */}
      <div className="bg-slate-900 text-slate-100 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {en
                ? 'Active Commercial Portal Preview · Connected to Live Local JSON Store'
                : 'Preview Ativo do Portal Comercial · Ligado à Base de Dados Real (Registos e Referências Confirmadas)'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-md overflow-hidden border border-slate-700 bg-slate-950">
              <button
                type="button"
                onClick={() => switchLang('pt')}
                className={`px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  lang === 'pt' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                PT
              </button>
              <button
                type="button"
                onClick={() => switchLang('en')}
                className={`px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  lang === 'en' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
            <button
              type="button"
              onClick={() => copyToClipboard(previewShareUrl, 'previewUrl')}
              className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedKey === 'previewUrl' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>
                {copiedKey === 'previewUrl'
                  ? en
                    ? 'Link Copied'
                    : 'Link Copiado'
                  : en
                  ? 'Copy Preview Link'
                  : 'Copiar Link Preview'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchToConsole('sourcing_suite')}
              className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{en ? 'API Console' : 'Voltar à Consola API'}</span>
            </button>
          </div>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-14">
        {/* SECTION 1: Hero & Technical Search + Google Search Grounding */}
        <section id="pesquisa" className="space-y-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-medium text-sky-700">
              {en
                ? 'Luanda · Benguela · Huambo · Technical Supply & Maintenance'
                : 'Luanda · Benguela · Huambo · Fornecimento & Serviços Técnicos'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight text-balance">
              {en
                ? 'Technical sourcing, facility maintenance and commercial orders in Angola'
                : 'Sourcing técnico, manutenção de instalações e pedidos comerciais em Angola'}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {en
                ? 'Search specifications and verified suppliers in real time, submit Commercial Orders with instant official reference codes, track RFQs & Purchase Orders, or apply as a verified partner.'
                : 'Pesquise especificações e fornecedores verificados em tempo real ou submeta diretamente o seu Pedido Comercial com emissão imediata de referência oficial após confirmação.'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runCatalogSearch();
              }}
              className="flex flex-col md:flex-row gap-3"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    en
                      ? 'e.g. PP strapping 9mm, formaldehyde 37%, AC 24000 BTU, HVAC maintenance...'
                      : 'Ex.: cinta PP 9 mm, formol 37%, ar condicionado 24000 BTU, manutenção AVAC...'
                  }
                  className="w-full bg-slate-50 border border-slate-300 pl-10 pr-3 py-2.5 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-sky-600"
                />
              </div>

              <select
                value={searchLocation}
                onChange={(e) => setSearchLocation(e.target.value)}
                className="w-full md:w-44 bg-slate-50 border border-slate-300 px-3 py-2.5 rounded-lg text-sm text-slate-900"
              >
                <option value="Luanda">Luanda</option>
                <option value="Angola">{en ? 'Angola General' : 'Angola Geral'}</option>
                <option value="Benguela">Benguela</option>
                <option value="Huambo">Huambo</option>
              </select>

              <button
                type="submit"
                disabled={searching}
                className="px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4" />
                <span>{searching ? (en ? 'Searching...' : 'Pesquisando...') : en ? 'Search Catalog' : 'Pesquisar Catálogo'}</span>
              </button>

              <button
                type="button"
                disabled={groundingLoading}
                onClick={runWebGrounding}
                className="px-5 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Globe className="w-4 h-4" />
                <span>{groundingLoading ? (en ? 'Querying Web...' : 'Consultando Web...') : en ? 'Web Search (Google)' : 'Pesquisar Web (Google)'}</span>
              </button>
            </form>

            {searchPlan && (
              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                <div>
                  <span className="font-semibold text-slate-900">
                    {en ? 'Technical interpretation:' : 'Interpretação técnica:'}
                  </span>{' '}
                  {searchPlan.interpretation?.label_pt}
                </div>
                <div className="font-mono tabular-nums text-slate-700">
                  {en ? 'Estimated lead time:' : 'Prazo estimado:'}{' '}
                  {searchPlan.angola_focus?.lead_time_estimated || (en ? '24–48 hours' : '24–48 horas')}
                </div>
              </div>
            )}

            {/* Google Search Grounding Response */}
            {(groundingLoading || groundingError || groundingResult) && (
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900">
                    {en ? 'Live Web Results (Google Search Grounding)' : 'Resultados Web Atualizados (Google Search Grounding)'}
                  </span>
                  <span className="font-mono text-slate-500">gemini-4-hydrogen · {searchLocation}</span>
                </div>

                {groundingLoading && (
                  <div className="flex items-center gap-2 text-xs text-sky-700 py-2">
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{en ? 'Checking references and suppliers on the web...' : 'A consultar referências e fornecedores na Web...'}</span>
                  </div>
                )}

                {groundingError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{groundingError}</span>
                  </div>
                )}

                {groundingResult && (
                  <div className="space-y-3">
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                      {groundingResult.summary}
                    </div>
                    {Array.isArray(groundingResult.sources) && groundingResult.sources.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {groundingResult.sources.map((src: { title?: string; url: string }, idx: number) => (
                          <a
                            key={idx}
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-3 rounded-lg bg-white border border-slate-200 hover:border-sky-600 transition-colors flex items-center justify-between gap-2 text-xs group"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 group-hover:text-sky-700 truncate">
                                {src.title || src.url}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 truncate">{src.url}</div>
                            </div>
                            <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-700 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Verified Matches Grid */}
            {searchResults?.matches?.length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold text-slate-800">
                    {en
                      ? `Verified Suppliers & Catalog (${searchResults.matches.length})`
                      : `Fornecedores e Catálogo Verificado (${searchResults.matches.length})`}
                  </span>
                  <span>{en ? 'Click an item to prefill the Commercial Order' : 'Clique num item para preencher o Pedido Comercial'}</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {searchResults.matches.slice(0, 6).map((m: MatchItem, idx: number) => (
                    <div
                      key={idx}
                      className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="font-mono tabular-nums">{en ? 'Confidence' : 'Confiança'} {m.score}%</span>
                          <span className="font-medium text-emerald-700">
                            {m.status === 'in_stock_confirmed'
                              ? en ? 'Stock confirmed' : 'Stock confirmado'
                              : en ? 'Verified supplier' : 'Fornecedor validado'}
                          </span>
                        </div>
                        <h3 className="font-semibold text-sm text-slate-900">
                          {m.item.name_pt || m.item.name}
                        </h3>
                        {m.item.specification && (
                          <p className="text-xs text-slate-600">{m.item.specification}</p>
                        )}
                        {m.supplier && (
                          <div className="pt-2 border-t border-slate-200 text-xs text-slate-600 space-y-0.5">
                            <div className="flex items-center gap-1.5 font-medium text-slate-800">
                              <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              <span className="truncate">{m.supplier.name}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-slate-500">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span>{m.supplier.location}</span>
                            </div>
                          </div>
                        )}
                      </div>

                      <a
                        href="#pedido-comercial"
                        onClick={() => {
                          setCoServiceArea('Fornecimento de materiais');
                          setCoDescription(
                            `Solicitação de fornecimento: ${m.item.name_pt || m.item.name}${
                              m.item.specification ? ` (${m.item.specification})` : ''
                            }. Quantidade: ___. Local: ${searchLocation}.`
                          );
                          setCoStep('draft');
                        }}
                        className="text-xs font-semibold text-sky-700 hover:text-sky-800 inline-flex items-center gap-1"
                      >
                        <span>{en ? 'Add to Commercial Order' : 'Incluir no Pedido Comercial'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* SECTION 2: PEDIDO COMERCIAL (Production Form Flow) */}
        <section id="pedido-comercial" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {en ? 'COMMERCIAL ORDER' : 'PEDIDO COMERCIAL'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {en
                ? 'Submit your commercial order. Specify the service area, location and target timeline. For supply requests, include product name, quantity, unit and technical specification.'
                : 'Submeta o seu pedido comercial. Indique a área de serviço, a localização e o prazo pretendido. Nos pedidos de fornecimento, identifique o produto, a quantidade, a unidade e a especificação técnica.'}
            </p>
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2 leading-relaxed">
              <div className="font-semibold">{en ? 'Security & Data Protection' : 'Segurança e Proteção de Dados'}</div>
              <p>
                {en
                  ? 'Do not include passwords, banking details, or identification documents in the commercial form.'
                  : 'Não inclua palavras-passe, dados bancários ou documentos de identificação no formulário comercial.'}
              </p>
              <p className="text-amber-900">
                {en
                  ? 'The reference code is only issued after registration is confirmed. Registration does not constitute a quote, availability confirmation, or order acceptance.'
                  : 'A referência só é apresentada após confirmação do registo. O registo não constitui cotação, confirmação de disponibilidade ou aceitação de encomenda.'}
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            {coError && (
              <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{coError}</span>
              </div>
            )}

            {coStep === 'confirmed' && coConfirmation ? (
              (() => {
                const summaryText = buildOrderSummary({
                  reference: coConfirmation.reference,
                  formReference: coConfirmation.formReference,
                  name: coName,
                  company: coCompany,
                  location: coLocation,
                  status: 'received',
                  item: coDescription.slice(0, 120),
                });
                return (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2.5 text-emerald-700">
                      <CheckCircle2 className="w-6 h-6 shrink-0" />
                      <h3 className="font-display text-lg font-bold text-slate-900">
                        {en ? 'Commercial Order Registered & Confirmed' : 'Pedido Comercial Registado e Confirmado'}
                      </h3>
                    </div>

                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-sm">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-600">{en ? 'Official Reference:' : 'Referência Oficial:'}</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {coConfirmation.reference}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-600">{en ? 'Form Intake Ref:' : 'Registo de Entrada:'}</span>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {coConfirmation.formReference}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-slate-200 text-xs text-slate-600 break-all">
                        {en ? 'Tracking link:' : 'Ligação de acompanhamento:'}{' '}
                        <span className="font-mono text-slate-900 select-all">{coConfirmation.trackingPath}</span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      {coConfirmation.notice}
                    </p>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (coConfirmation.request) {
                            exportOrderReceiptPdf(coConfirmation.request, {
                              formReference: coConfirmation.formReference,
                              notice: coConfirmation.notice,
                            });
                          }
                        }}
                        className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{en ? 'PDF Receipt' : 'Descarregar Recibo PDF'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => copyToClipboard(buildOrderDirectUrl(coConfirmation.reference), 'co_link')}
                        className="px-3.5 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        {copiedKey === 'co_link' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedKey === 'co_link'
                            ? en ? 'Link Copied' : 'Link Copiado'
                            : en ? 'Direct Link' : 'Link Direto'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => copyToClipboard(summaryText, 'co_summary')}
                        className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        {copiedKey === 'co_summary' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedKey === 'co_summary'
                            ? en ? 'Copied' : 'Copiado'
                            : en ? 'Copy Summary' : 'Copiar Resumo'}
                        </span>
                      </button>

                      <a
                        href={buildWhatsappUrl(summaryText)}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>

                      <a
                        href={buildMailtoUrl(`HMATIAS ${coConfirmation.reference}`, summaryText)}
                        className="px-3.5 py-2 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>E-mail</span>
                      </a>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      <a
                        href="#acompanhar"
                        className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                      >
                        {en ? 'Track Order Below' : 'Ver Estado do Pedido Abaixo'}
                      </a>
                      <button
                        type="button"
                        onClick={() => onSwitchToConsole('sourcing_suite')}
                        className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                      >
                        {en ? 'Open in HMATIAS Console' : 'Abrir na Consola HMATIAS'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCoConfirmation(null);
                          setCoDescription('');
                          setCoConsent(false);
                          setCoStep('draft');
                        }}
                        className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                      >
                        {en ? 'Submit Another Order' : 'Submeter Novo Pedido'}
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : coStep === 'review' ? (
              <div className="space-y-4">
                <h3 className="font-display text-base font-bold text-slate-900">
                  {en ? 'Confirm Details Before Sending' : 'Confirmação Antes do Envio'}
                </h3>

                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-sm text-slate-700">
                  <div>
                    <span className="text-slate-500">{en ? 'Name:' : 'Nome:'}</span>{' '}
                    <strong className="text-slate-900">{coName}</strong>
                  </div>
                  {coCompany && (
                    <div>
                      <span className="text-slate-500">{en ? 'Company:' : 'Empresa:'}</span> {coCompany}
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500">{en ? 'Contact:' : 'Contacto:'}</span> {coEmail || '—'} ·{' '}
                    <span className="font-mono tabular-nums">{coPhone}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">{en ? 'Service area:' : 'Área de serviço:'}</span>{' '}
                    <strong className="text-slate-900">{coServiceArea}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">{en ? 'Site / delivery location:' : 'Local da obra / entrega:'}</span> {coLocation}
                  </div>
                  <div>
                    <span className="text-slate-500">{en ? 'Target timeline:' : 'Prazo pretendido:'}</span> {coNeededBy || (en ? 'To be confirmed' : 'A confirmar')}
                  </div>
                  <div className="pt-2 border-t border-slate-200">
                    <span className="text-slate-500 block text-xs mb-1">{en ? 'Order description:' : 'Descrição do pedido:'}</span>
                    <div className="text-slate-900 whitespace-pre-wrap">{coDescription}</div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={coSubmitting}
                    onClick={handleConfirmOrder}
                    className="px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {coSubmitting
                        ? en ? 'Registering Order...' : 'Registando Pedido...'
                        : en ? 'Confirm & Register Order' : 'Confirmar e Registar Pedido'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={coSubmitting}
                    onClick={() => setCoStep('draft')}
                    className="px-4 py-2.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors whitespace-nowrap"
                  >
                    {en ? 'Back & Edit' : 'Voltar e Editar'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handlePrepareOrder} className="space-y-4 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">{en ? 'Full name *' : 'Nome *'}</label>
                    <input
                      type="text"
                      required
                      value={coName}
                      onChange={(e) => setCoName(e.target.value)}
                      placeholder={en ? 'Full name' : 'Nome completo'}
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">{en ? 'Company' : 'Empresa'}</label>
                    <input
                      type="text"
                      value={coCompany}
                      onChange={(e) => setCoCompany(e.target.value)}
                      placeholder={en ? 'Company name' : 'Nome da empresa'}
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {en ? 'Business email' : 'E-mail profissional'}
                    </label>
                    <input
                      type="email"
                      value={coEmail}
                      onChange={(e) => setCoEmail(e.target.value)}
                      placeholder={HMATIAS_EMAIL}
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {en ? 'Phone / WhatsApp *' : 'Telefone / WhatsApp *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={coPhone}
                      onChange={(e) => setCoPhone(e.target.value)}
                      placeholder="+244948806673"
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 font-mono focus:outline-none focus:border-sky-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {en ? 'Service area *' : 'Área de serviço *'}
                    </label>
                    <select
                      value={coServiceArea}
                      onChange={(e) => setCoServiceArea(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 focus:outline-none focus:border-sky-600"
                    >
                      <option value="Manutenção de instalações">{en ? 'Facility maintenance' : 'Manutenção de instalações'}</option>
                      <option value="Fornecimento de materiais">{en ? 'Material supply' : 'Fornecimento de materiais'}</option>
                      <option value="Construção civil e obras">{en ? 'Civil construction & works' : 'Construção civil e obras'}</option>
                      <option value="Sourcing industrial e logística">{en ? 'Industrial sourcing & logistics' : 'Sourcing industrial e logística'}</option>
                      <option value="Climatização e AVAC">{en ? 'Air conditioning & HVAC' : 'Climatização e AVAC'}</option>
                      <option value="Equipamentos e EPI">{en ? 'Equipment & PPE' : 'Equipamentos e EPI'}</option>
                      <option value="Outro serviço">{en ? 'Other service' : 'Outro serviço'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {en ? 'Site / delivery location *' : 'Local da obra / entrega *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={coLocation}
                      onChange={(e) => setCoLocation(e.target.value)}
                      placeholder="Luanda"
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {en ? 'Target timeline' : 'Prazo pretendido'}
                  </label>
                  <input
                    type="text"
                    value={coNeededBy}
                    onChange={(e) => setCoNeededBy(e.target.value)}
                    placeholder={en ? 'e.g. This week / 48 hours / 15 days' : 'Ex.: Esta semana / 48 horas / 15 dias'}
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 focus:outline-none focus:border-sky-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {en ? 'Order description *' : 'Descrição do pedido *'}
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={coDescription}
                    onChange={(e) => setCoDescription(e.target.value)}
                    placeholder={
                      en
                        ? 'Describe the required service or specify product, quantity, unit and technical requirements...'
                        : 'Descreva a intervenção necessária ou identifique o produto, quantidade, unidade e especificação técnica...'
                    }
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 focus:outline-none focus:border-sky-600"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={coConsent}
                    onChange={(e) => setCoConsent(e.target.checked)}
                    className="mt-0.5 rounded border-slate-400 text-sky-700"
                  />
                  <span>
                    {en
                      ? 'I authorize HMATIAS to register this order and contact me under the Privacy Policy. *'
                      : 'Autorizo a HMATIAS a registar este pedido e a contactar-me nos termos da Política de Privacidade. *'}
                  </span>
                </label>

                <div className="pt-2 space-y-2.5">
                  <button
                    type="submit"
                    className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <span>{en ? 'Review order' : 'Preparar pedido'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* SECTION 3: PUBLIC TRACKING — RFQ & PURCHASE ORDER (PO) */}
        <section id="acompanhar" className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {en ? 'Public Tracking · RFQ & Purchase Orders (PO)' : 'Acompanhar Pedido Comercial & Ordem de Compra (PO)'}
              </h2>
              <p className="text-xs text-slate-600">
                {en
                  ? 'Check real-time RFQ progress, approve commercial proposals to issue a PO, or track an existing Purchase Order with its private token.'
                  : 'Consulte o estado em tempo real do seu RFQ, aprove propostas comerciais para emitir PO ou acompanhe uma Ordem de Compra com token privado.'}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200 self-start lg:self-auto shrink-0">
              <button
                type="button"
                onClick={() => setTrackMode('rfq')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  trackMode === 'rfq'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {en ? 'RFQ / Order' : 'RFQ / Pedido'}
              </button>
              <button
                type="button"
                onClick={() => setTrackMode('po')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  trackMode === 'po'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>{en ? 'Purchase Order (PO)' : 'Ordem de Compra (PO)'}</span>
              </button>
            </div>
          </div>

          {/* MODE A: RFQ / Commercial Order Tracking */}
          {trackMode === 'rfq' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <form onSubmit={handleTrackLookup} className="flex items-center gap-2 flex-1 sm:flex-initial">
                  <input
                    type="text"
                    value={trackRefInput}
                    onChange={(e) => setTrackRefInput(e.target.value)}
                    placeholder="Ex.: RFQ-AO-2026-0043"
                    className="flex-1 sm:w-56 bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:border-sky-600"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    {en ? 'Look up' : 'Consultar'}
                  </button>
                </form>

                <div className="flex items-center gap-2">
                  {recentOrders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => exportAllOrdersSummaryPdf(recentOrders)}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{en ? 'Summary PDF' : 'Resumo Geral (PDF)'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={fetchRecentOrders}
                    disabled={loadingOrders}
                    className="p-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-600 shrink-0"
                    title={en ? 'Refresh list' : 'Atualizar lista'}
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingOrders ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {trackError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {trackError}
                </div>
              )}

              {approvalMessage && (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        {en
                          ? `Proposal approved for ${approvalMessage.rfqRef} — Purchase Order ${approvalMessage.poCode} issued!`
                          : `Proposta aprovada para ${approvalMessage.rfqRef} — Ordem de Compra ${approvalMessage.poCode} emitida!`}
                      </div>
                      {approvalMessage.token && (
                        <div className="font-mono text-[11px] text-emerald-800 mt-0.5">
                          Token: {approvalMessage.token}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          buildPoDirectUrl(approvalMessage.poCode, approvalMessage.token),
                          'approval_po_lnk'
                        )
                      }
                      className="px-3 py-1.5 rounded-md bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {copiedKey === 'approval_po_lnk' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedKey === 'approval_po_lnk'
                          ? en ? 'Link Copied' : 'Link Copiado'
                          : en ? 'Copy PO Link' : 'Copiar Link PO'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTrackMode('po');
                        if (approvalMessage.token) {
                          lookupPurchaseOrder(approvalMessage.poCode, approvalMessage.token);
                        }
                      }}
                      className="px-3 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      {en ? 'Open PO Tracker' : 'Rastrear esta PO'}
                    </button>
                  </div>
                </div>
              )}

              {trackedOrder ? (
                (() => {
                  const rfqSummary = buildOrderSummary({
                    reference: trackedOrder.reference,
                    name: trackedOrder.contact?.name,
                    company: trackedOrder.contact?.company,
                    location: trackedOrder.delivery?.location,
                    status: trackedOrder.status,
                    item: trackedOrder.items?.[0]?.name || trackedOrder.items?.[0]?.description,
                  });
                  return (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      <div className="lg:col-span-5 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-base text-slate-900 tabular-nums">
                            {trackedOrder.reference}
                          </span>
                          <span className="font-mono uppercase font-semibold text-sky-700">
                            {trackedOrder.status.replace(/_/g, ' ')}
                          </span>
                        </div>

                        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-slate-700">
                          <div>
                            <span className="text-slate-500">{en ? 'Requester:' : 'Solicitante:'}</span>{' '}
                            <strong className="text-slate-900">{trackedOrder.contact?.name}</strong>
                            {trackedOrder.contact?.company ? ` · ${trackedOrder.contact.company}` : ''}
                          </div>
                          <div>
                            <span className="text-slate-500">{en ? 'Delivery / Site:' : 'Entrega / Obra:'}</span>{' '}
                            {trackedOrder.delivery?.location}
                          </div>
                          <div>
                            <span className="text-slate-500">{en ? 'Subject:' : 'Objeto:'}</span>{' '}
                            {trackedOrder.items?.[0]?.name || trackedOrder.items?.[0]?.description || (en ? 'Commercial order' : 'Pedido comercial')}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => exportOrderReceiptPdf(trackedOrder)}
                            className="px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Download className="w-3 h-3" />
                            <span>{en ? 'PDF Receipt' : 'Recibo PDF'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              copyToClipboard(
                                buildOrderDirectUrl(trackedOrder.reference),
                                `trk_rfq_lnk_${trackedOrder.id}`
                              )
                            }
                            className="px-2.5 py-1.5 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            {copiedKey === `trk_rfq_lnk_${trackedOrder.id}` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Link2 className="w-3 h-3" />
                            )}
                            <span>
                              {copiedKey === `trk_rfq_lnk_${trackedOrder.id}`
                                ? en ? 'Link Copied' : 'Link Copiado'
                                : en ? 'Direct Link' : 'Link Direto'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(rfqSummary, `trk_rfq_${trackedOrder.id}`)}
                            className="px-2.5 py-1.5 rounded-md border border-slate-300 hover:bg-slate-50 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            {copiedKey === `trk_rfq_${trackedOrder.id}` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedKey === `trk_rfq_${trackedOrder.id}` ? (en ? 'Copied' : 'Copiado') : en ? 'Copy' : 'Copiar'}</span>
                          </button>
                          <a
                            href={buildWhatsappUrl(rfqSummary)}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WhatsApp</span>
                          </a>
                          <a
                            href={buildMailtoUrl(`HMATIAS ${trackedOrder.reference}`, rfqSummary, trackedOrder.contact?.email)}
                            className="px-2.5 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Mail className="w-3 h-3" />
                            <span>E-mail</span>
                          </a>
                        </div>

                        {recentOrders.length > 1 && (
                          <div className="space-y-1.5 pt-2">
                            <div className="text-xs font-semibold text-slate-600">{en ? 'Recent Orders' : 'Registos Recentes'}</div>
                            <div className="flex flex-wrap gap-1.5">
                              {recentOrders.slice(0, 6).map((ord) => (
                                <button
                                  key={ord.id}
                                  type="button"
                                  onClick={() => {
                                    setTrackedOrder(ord);
                                    setTrackRefInput(ord.reference);
                                    setTrackError(null);
                                    setApprovalMessage(null);
                                  }}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono tabular-nums border transition-colors ${
                                    trackedOrder.id === ord.id
                                      ? 'bg-slate-900 text-white border-slate-900'
                                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {ord.reference}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="lg:col-span-7 space-y-3">
                        <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-slate-500" />
                          <span>{en ? 'Commercial Validation Timeline' : 'Histórico de Validação Comercial'}</span>
                        </div>
                        <div className="space-y-2">
                          {trackedOrder.timeline?.map((step, i) => (
                            <div
                              key={i}
                              className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div>
                                <div className="font-semibold text-slate-900">{step.title_pt}</div>
                                <div className="text-slate-600 mt-0.5">{step.description_pt}</div>
                              </div>
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                                {new Date(step.timestamp).toLocaleString(en ? 'en-GB' : 'pt-PT')}
                              </span>
                            </div>
                          ))}
                        </div>

                        {trackedOrder.proposals && trackedOrder.proposals.length > 0 && (
                          <div className="space-y-2 pt-2">
                            <div className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5" />
                              <span>{en ? 'Issued Commercial Proposals' : 'Propostas Comerciais Emitidas'}</span>
                            </div>
                            {trackedOrder.proposals.map((p, idx) => (
                              <div
                                key={idx}
                                className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs flex flex-wrap items-center justify-between gap-3"
                              >
                                <div>
                                  <div className="font-semibold text-slate-900">{p.supplier_name}</div>
                                  <div className="text-slate-600 tabular-nums">
                                    {en ? 'Lead time:' : 'Prazo:'} {p.lead_time_days}{' '}
                                    {en ? 'business days' : 'dias úteis'}
                                  </div>
                                </div>
                                <div className="flex items-center gap-3">
                                  <div className="font-mono font-bold text-emerald-800 tabular-nums text-sm">
                                    {Number(p.total_kz).toLocaleString('pt-PT')} Kz
                                  </div>
                                  {trackedOrder.status !== 'awarded' && (
                                    <button
                                      type="button"
                                      disabled={approvingProposalIdx !== null}
                                      onClick={() => handleApproveProposal(idx)}
                                      className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-[11px] transition-colors whitespace-nowrap"
                                    >
                                      {approvingProposalIdx === idx
                                        ? en ? 'Issuing PO...' : 'A emitir PO...'
                                        : en ? 'Approve Proposal & Issue PO' : 'Aprovar Proposta & Emitir PO'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="py-10 text-center text-xs text-slate-500">
                  {en
                    ? 'No order selected. Submit a Commercial Order above to track its progress.'
                    : 'Nenhum pedido selecionado. Submeta um Pedido Comercial acima para acompanhar o processo.'}
                </div>
              )}
            </div>
          )}

          {/* MODE B: Purchase Order (PO) Tracking */}
          {trackMode === 'po' && (
            <div className="space-y-5">
              <form onSubmit={handleTrackPoSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {en ? 'PO Code' : 'Código da PO'}
                  </label>
                  <input
                    type="text"
                    value={poCodeInput}
                    onChange={(e) => setPoCodeInput(e.target.value)}
                    placeholder="PO-AO-2026-0001"
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {en ? 'Private Tracking Token' : 'Token Privado de Rastreio'}
                  </label>
                  <input
                    type="text"
                    value={poTokenInput}
                    onChange={(e) => setPoTokenInput(e.target.value)}
                    placeholder="po_tok_..."
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div className="md:col-span-4 flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={poLoading}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    {poLoading ? (en ? 'Checking...' : 'Consultando...') : en ? 'Track PO' : 'Consultar PO'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPoCodeInput('PO-AO-2026-0001');
                      setPoTokenInput('po_tok_hmatias_demo_2026');
                      lookupPurchaseOrder('PO-AO-2026-0001', 'po_tok_hmatias_demo_2026');
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap"
                  >
                    {en ? 'Load Demo PO' : 'Carregar PO Demo'}
                  </button>
                </div>
              </form>

              {poError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {poError}
                </div>
              )}

              {trackedPo ? (
                (() => {
                  const poSummary = buildPoSummary(trackedPo);
                  return (
                    <div className="space-y-5">
                      {/* 6-Stage Progress Timeline */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                        {PO_STAGES.map((stage, i) => {
                          const completed = activePoStageIdx >= i;
                          const isCurrent = activePoStageIdx === i;
                          return (
                            <div
                              key={stage}
                              className={`p-3 rounded-lg border text-xs ${
                                isCurrent
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : completed
                                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                  : 'bg-slate-50 text-slate-400 border-slate-200'
                              }`}
                            >
                              <div className="font-mono text-[10px] opacity-75">0{i + 1}</div>
                              <div className="font-semibold mt-0.5">
                                {en ? PO_STAGE_LABELS[stage].en : PO_STAGE_LABELS[stage].pt}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
                        <div className="lg:col-span-6 p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                            <span className="font-mono font-bold text-base text-slate-900">{trackedPo.po_code}</span>
                            <span
                              className={`font-mono font-bold ${
                                trackedPo.three_way_match_status === 'APROVADO'
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              3-Way: {trackedPo.three_way_match_status}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">{en ? 'Supplier:' : 'Fornecedor:'}</span>{' '}
                            <strong className="text-slate-900">{trackedPo.supplier_name}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">{en ? 'Delivery Location:' : 'Local de Entrega:'}</span>{' '}
                            {trackedPo.location}
                          </div>
                          <div>
                            <span className="text-slate-500">{en ? 'Estimated Delivery:' : 'Previsão de Entrega:'}</span>{' '}
                            <span className="font-mono tabular-nums">{trackedPo.estimated_delivery || '-'}</span>
                          </div>
                          {trackedPo.rfq_reference && (
                            <div>
                              <span className="text-slate-500">{en ? 'Linked RFQ:' : 'RFQ Associada:'}</span>{' '}
                              <span className="font-mono">{trackedPo.rfq_reference}</span>
                            </div>
                          )}
                          {trackedPo.total_kz !== undefined && (
                            <div>
                              <span className="text-slate-500">{en ? 'Total:' : 'Valor Total:'}</span>{' '}
                              <strong className="font-mono tabular-nums text-slate-900">
                                {Number(trackedPo.total_kz).toLocaleString('pt-PT')} Kz
                              </strong>
                            </div>
                          )}

                          {/* Full 3-Way Matching Details */}
                          {trackedPo.three_way_match && (
                            <div className="pt-3 mt-2 border-t border-slate-200 space-y-2">
                              <div className="font-semibold text-slate-800">
                                {en ? '3-Way Matching Verification' : 'Conferência 3-Way Matching'}
                              </div>
                              <div className="grid grid-cols-2 gap-2 text-[11px]">
                                <div className="p-2 rounded bg-white border border-slate-200">
                                  <div className="text-slate-500">{en ? 'Delivery Note (GR)' : 'Guia Entrega (GR)'}</div>
                                  <div className="font-mono font-semibold text-slate-900">
                                    {trackedPo.three_way_match.delivery_note_ref || '-'}
                                  </div>
                                  <div className="text-slate-500">
                                    {trackedPo.three_way_match.delivery_qty_ok === true
                                      ? en ? 'Qty OK' : 'Qtd conforme'
                                      : trackedPo.three_way_match.delivery_qty_ok === false
                                      ? en ? 'Qty mismatch' : 'Divergência Qtd'
                                      : en ? 'Qty pending' : 'Qtd pendente'}
                                  </div>
                                </div>
                                <div className="p-2 rounded bg-white border border-slate-200">
                                  <div className="text-slate-500">{en ? 'Invoice' : 'Fatura'}</div>
                                  <div className="font-mono font-semibold text-slate-900">
                                    {trackedPo.three_way_match.invoice_ref || '-'}
                                  </div>
                                  <div className="font-mono text-slate-700 tabular-nums">
                                    {trackedPo.three_way_match.invoice_amount_kz !== undefined
                                      ? `${Number(trackedPo.three_way_match.invoice_amount_kz).toLocaleString('pt-PT')} Kz`
                                      : en ? 'Pending amount' : 'Valor pendente'}
                                  </div>
                                </div>
                              </div>
                              {trackedPo.three_way_match.variance_kz !== undefined && (
                                <div
                                  className={`font-mono text-[11px] font-bold tabular-nums ${
                                    Math.abs(trackedPo.three_way_match.variance_kz) > 0.01
                                      ? 'text-rose-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {en ? 'Variance' : 'Divergência'}:{' '}
                                  {trackedPo.three_way_match.variance_kz > 0 ? '+' : ''}
                                  {Number(trackedPo.three_way_match.variance_kz).toLocaleString('pt-PT')} Kz
                                </div>
                              )}
                              {Array.isArray(trackedPo.three_way_match.alerts) &&
                                trackedPo.three_way_match.alerts.length > 0 && (
                                  <div className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-start gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
                                    <span>{trackedPo.three_way_match.alerts.join(' · ')}</span>
                                  </div>
                                )}
                            </div>
                          )}
                        </div>

                        <div className="lg:col-span-6 space-y-3">
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                            <div className="font-semibold text-slate-800">{en ? 'Approved Items' : 'Itens Aprovados'}</div>
                            {Array.isArray(trackedPo.items) && trackedPo.items.length > 0 ? (
                              trackedPo.items.map((it, idx) => (
                                <div key={idx} className="flex items-center justify-between gap-2 text-slate-700">
                                  <span>{it.name}</span>
                                  <span className="font-mono tabular-nums text-slate-900">
                                    {it.quantity} {it.unit || 'unid.'}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <div className="text-slate-500">-</div>
                            )}
                            {trackedPo.notes && (
                              <div className="pt-2 border-t border-slate-200 text-slate-600">{trackedPo.notes}</div>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => exportPurchaseOrderPdf(trackedPo, lang)}
                              className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{en ? 'Export PO (PDF)' : 'Exportar PO (PDF)'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const tok = trackedPo.po_code === poCodeInput.trim() ? poTokenInput.trim() : undefined;
                                copyToClipboard(buildPoDirectUrl(trackedPo.po_code, tok), `po_lnk_${trackedPo.po_code}`);
                              }}
                              className="px-3 py-1.5 rounded-md border border-slate-300 hover:bg-slate-50 text-sky-800 font-semibold text-[11px] inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              {copiedKey === `po_lnk_${trackedPo.po_code}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Link2 className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedKey === `po_lnk_${trackedPo.po_code}` ? (en ? 'Link Copied' : 'Link Copiado') : en ? 'Direct Link' : 'Link Direto'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(poSummary, `po_sum_${trackedPo.po_code}`)}
                              className="px-3 py-1.5 rounded-md border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-[11px] inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              {copiedKey === `po_sum_${trackedPo.po_code}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedKey === `po_sum_${trackedPo.po_code}` ? (en ? 'Copied' : 'Copiado') : en ? 'Copy Summary' : 'Copiar Resumo'}</span>
                            </button>
                            <a
                              href={buildWhatsappUrl(poSummary)}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-[11px] inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                            <a
                              href={buildMailtoUrl(`HMATIAS ${trackedPo.po_code}`, poSummary)}
                              className="px-3 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white font-semibold text-[11px] inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>E-mail</span>
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="py-8 text-center text-xs text-slate-500">
                  {en
                    ? 'Enter a Purchase Order code and private token above, or click "Load Demo PO" to preview.'
                    : 'Introduza o código da Ordem de Compra e o token privado acima, ou clique em "Carregar PO Demo".'}
                </div>
              )}
            </div>
          )}
        </section>

        {/* SECTION 4: PARTNER & SUPPLIER APPLICATION */}
        <section id="parceiros" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-sky-700">
              <Handshake className="w-4 h-4" />
              <span>{en ? 'HMATIAS Supplier Network' : 'Rede de Fornecedores HMATIAS'}</span>
            </div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {en ? 'Partner & Supplier Application' : 'Candidatura de Parceiros & Fornecedores'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {en
                ? 'Register your company to supply industrial materials, construction equipment, HVAC maintenance, or logistics services in Angola. Applications are deduplicated by NIF and reviewed by our commercial team.'
                : 'Registe a sua empresa para fornecimento industrial, materiais de construção, climatização/AVAC ou logística em Angola. Cada candidatura é validada por NIF e acompanhada na consola interna.'}
            </p>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            {pError && (
              <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{pError}</span>
              </div>
            )}

            {pConfirmation ? (
              (() => {
                const pSummary = buildPartnerSummary(pConfirmation.application);
                return (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2.5 text-emerald-700">
                      <CheckCircle2 className="w-6 h-6 shrink-0" />
                      <h3 className="font-display text-lg font-bold text-slate-900">
                        {pConfirmation.duplicate
                          ? en
                            ? 'Existing Application Found for this NIF'
                            : 'Candidatura Já Existente para este NIF'
                          : en
                          ? 'Partner Application Registered'
                          : 'Candidatura de Parceiro Registada'}
                      </h3>
                    </div>
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-sm">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-600">{en ? 'Reference:' : 'Referência:'}</span>
                        <span className="font-mono font-bold text-slate-900">{pConfirmation.reference}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-600">{en ? 'Company:' : 'Empresa:'}</span>
                        <span className="font-medium text-slate-900">{pConfirmation.application.companyName}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-600">NIF:</span>
                        <span className="font-mono text-slate-700">{pConfirmation.application.registrationNumber}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => exportPartnerApplicationPdf(pConfirmation.application, lang)}
                        className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{en ? 'Export PDF' : 'Exportar PDF'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(pSummary, 'partner_sum')}
                        className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {copiedKey === 'partner_sum' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === 'partner_sum' ? (en ? 'Copied' : 'Copiado') : en ? 'Copy Summary' : 'Copiar Resumo'}</span>
                      </button>
                      <a
                        href={buildWhatsappUrl(pSummary)}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                      <a
                        href={buildMailtoUrl(`HMATIAS ${pConfirmation.reference}`, pSummary, pConfirmation.application.email)}
                        className="px-3.5 py-2 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>E-mail</span>
                      </a>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setPConfirmation(null);
                        setPCompanyName('');
                        setPNif('');
                        setPNote('');
                        setPConsent(false);
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                    >
                      {en ? 'Submit New Application' : 'Nova Candidatura'}
                    </button>
                  </div>
                );
              })()
            ) : (
              <form onSubmit={handlePartnerSubmit} className="space-y-4 text-sm">
                {/* Honeypot field */}
                <input
                  type="text"
                  name="website_url"
                  value={pHoneypot}
                  onChange={(e) => setPHoneypot(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  className="hidden"
                  aria-hidden="true"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {en ? 'Company name *' : 'Nome da empresa *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={pCompanyName}
                      onChange={(e) => setPCompanyName(e.target.value)}
                      placeholder={en ? 'e.g. Viana Industrial Supply Lda' : 'Ex.: Fornecedor Industrial Viana Lda'}
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {en ? 'NIF / Registration No. *' : 'NIF / N.º de Registo *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={pNif}
                      onChange={(e) => setPNif(e.target.value)}
                      placeholder="5001578065"
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 font-mono focus:outline-none focus:border-sky-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {en ? 'Partner type' : 'Tipo de parceiro'}
                    </label>
                    <select
                      value={pType}
                      onChange={(e) => setPType(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900"
                    >
                      <option value="supplier">{en ? 'Supplier' : 'Fornecedor'}</option>
                      <option value="distributor">{en ? 'Distributor' : 'Distribuidor'}</option>
                      <option value="manufacturer">{en ? 'Manufacturer' : 'Fabricante'}</option>
                      <option value="logistics">{en ? 'Logistics' : 'Logística'}</option>
                      <option value="service_provider">{en ? 'Service Provider' : 'Prestador de Serviços'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {en ? 'Country' : 'País'}
                    </label>
                    <select
                      value={pCountry}
                      onChange={(e) => setPCountry(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900"
                    >
                      <option value="AO">Angola (AO)</option>
                      <option value="PT">Portugal (PT)</option>
                      <option value="ZA">South Africa (ZA)</option>
                      <option value="BR">Brasil (BR)</option>
                      <option value="CN">China (CN)</option>
                      <option value="AE">UAE (AE)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {en ? 'City / Province' : 'Localidade'}
                    </label>
                    <input
                      type="text"
                      value={pLocality}
                      onChange={(e) => setPLocality(e.target.value)}
                      placeholder="Viana, Luanda"
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {en ? 'Contact person' : 'Nome do contacto'}
                    </label>
                    <input
                      type="text"
                      value={pContactName}
                      onChange={(e) => setPContactName(e.target.value)}
                      placeholder={en ? 'Commercial director' : 'Responsável comercial'}
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Website
                    </label>
                    <input
                      type="url"
                      value={pWebsite}
                      onChange={(e) => setPWebsite(e.target.value)}
                      placeholder="https://empresa.ao"
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      E-mail
                    </label>
                    <input
                      type="email"
                      value={pEmail}
                      onChange={(e) => setPEmail(e.target.value)}
                      placeholder="comercial@empresa.ao"
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      WhatsApp
                    </label>
                    <input
                      type="text"
                      value={pWhatsapp}
                      onChange={(e) => setPWhatsapp(e.target.value)}
                      placeholder="+244923000000"
                      className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    {en ? 'Declared capabilities *' : 'Capacidades comerciais *'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {CAPABILITY_OPTIONS.map((cap) => (
                      <label
                        key={cap.id}
                        className="flex items-center gap-2 text-xs text-slate-700 p-2 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer hover:border-slate-300"
                      >
                        <input
                          type="checkbox"
                          checked={pCapabilities.includes(cap.id)}
                          onChange={() => toggleCapability(cap.id)}
                          className="rounded border-slate-400 text-sky-700"
                        />
                        <span>{en ? cap.en : cap.pt}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {en ? 'Additional notes / portfolio' : 'Observações / portfólio'}
                  </label>
                  <textarea
                    rows={3}
                    value={pNote}
                    onChange={(e) => setPNote(e.target.value)}
                    placeholder={
                      en
                        ? 'Brands represented, lead times, warehouses, certifications...'
                        : 'Marcas representadas, prazos médios, armazéns, certificações...'
                    }
                    className="w-full bg-slate-50 border border-slate-300 px-3 py-2 rounded-lg text-slate-900"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pConsent}
                    onChange={(e) => setPConsent(e.target.checked)}
                    className="mt-0.5 rounded border-slate-400 text-sky-700"
                  />
                  <span>
                    {en
                      ? 'I confirm the accuracy of this data and accept privacy review by HMATIAS. *'
                      : 'Confirmo a exatidão dos dados e autorizo a análise pela equipa comercial da HMATIAS. *'}
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={pSubmitting}
                  className="px-6 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>
                    {pSubmitting
                      ? en ? 'Submitting...' : 'A submeter...'
                      : en ? 'Submit Partner Application' : 'Submeter Candidatura'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </section>
      </main>

      {/* Quiet Corporate Footer */}
      <footer className="bg-white border-t border-slate-200 text-xs text-slate-500 py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <span className="font-semibold text-slate-800">HMATIAS Prestação de Serviços e Construção Civil</span> · Luanda, Angola
          </div>
          <div className="flex items-center gap-4">
            <a
              href="https://comercialhmatiasps.com/source-ao/index.html"
              target="_blank"
              rel="noreferrer"
              className="hover:text-slate-900 transition-colors"
            >
              {en ? 'Commercial Portal' : 'Portal Comercial'}
            </a>
            <span>·</span>
            <button
              type="button"
              onClick={() => onSwitchToConsole('sourcing_suite')}
              className="hover:text-slate-900 transition-colors"
            >
              {en ? 'API Console & PR #327' : 'Consola API & PR #327'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
