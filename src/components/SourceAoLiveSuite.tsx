/**
 * Source AO by HMATIAS - Live Sourcing, RFQ, Website Forms & GitHub PR #327 Bridge
 * Designed for https://comercialhmatiasps.com/source-ao/
 */

import React, { useState, useEffect } from 'react';
import {
  Search,
  Send,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Building2,
  FileText,
  ExternalLink,
  Copy,
  Check,
  ShieldCheck,
  Zap,
  ArrowRight,
  RefreshCw,
  GitPullRequest,
  FileSpreadsheet,
  Inbox,
  Code2,
  AlertTriangle,
  Info,
  Globe,
  Sparkles,
  Download,
  Mail,
  MessageCircle,
  Link2,
} from 'lucide-react';
import PartnersAndPoPanel from './PartnersAndPoPanel.tsx';
import ExecutiveDashboardPanel from './ExecutiveDashboardPanel.tsx';
import { exportOrderReceiptPdf } from '../utils/pdfReceipt.ts';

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
  client_token: string;
  status: string;
  status_path: string;
  created_at: string;
  items: Array<{ name: string; description?: string; quantity: number | string; unit?: string; notes?: string }>;
  delivery: { location: string; urgency: string; target_date?: string; budget?: number; notes?: string };
  contact: { name: string; company?: string; email: string; phone: string };
  timeline: Array<{ status: string; timestamp: string; title_pt: string; description_pt: string }>;
  proposals?: Array<{ id?: string; supplier_name: string; total_kz: number; lead_time_days: number; issued_at?: string }>;
}

interface FormSubmission {
  id: string;
  reference: string;
  formType: 'contact' | 'quote' | 'supplier_onboarding' | 'catalog_inquiry' | 'rfq';
  sourcePage: string;
  sourceOrigin: string;
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  location?: string;
  subject?: string;
  message: string;
  status: 'new' | 'reviewed' | 'converted_to_rfq' | 'archived';
  linkedRfqId?: string;
  linkedRfqReference?: string;
  createdAt: string;
}

const DEV_ENVIRONMENT_URL = 'https://ais-dev-klp6jziehsza4z3z7zv267-909690239559.europe-west2.run.app';

export default function SourceAoLiveSuite({
  copyToClipboard,
  copiedKey,
}: {
  copyToClipboard: (text: string, id: string) => void;
  copiedKey: string | null;
}) {
  const [subTab, setSubTab] = useState<'executive' | 'search' | 'rfq' | 'rfq_manager' | 'forms' | 'opportunities' | 'runtime' | 'partners_po'>('executive');
  const [lang, setLang] = useState<'pt' | 'en'>(() => {
    try {
      return localStorage.getItem('hmatias_lang') === 'en' ? 'en' : 'pt';
    } catch {
      return 'pt';
    }
  });
  const toggleLang = () => {
    setLang((prev) => {
      const next = prev === 'pt' ? 'en' : 'pt';
      try { localStorage.setItem('hmatias_lang', next); } catch {}
      return next;
    });
  };

  // Search state
  const [searchQuery, setSearchQuery] = useState('cinta PP 9 mm 1 rolo urgente');
  const [location, setLocation] = useState('Luanda');
  const [urgency, setUrgency] = useState('urgent');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<any>(null);
  const [searchIntelligence, setSearchIntelligence] = useState<any>(null);
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingResult, setGroundingResult] = useState<any>(null);
  const [groundingError, setGroundingError] = useState<string | null>(null);

  // RFQ simulator state
  const [productName, setProductName] = useState('Cinta PP 9 mm para arquear');
  const [productQty, setProductQty] = useState('5');
  const [productUnit, setProductUnit] = useState('rolo');
  const [deliveryLocation, setDeliveryLocation] = useState('Viana, Luanda');
  const [buyerName, setBuyerName] = useState('Matias H. PS');
  const [buyerCompany, setBuyerCompany] = useState('HMATIAS Prestação de Serviços');
  const [buyerEmail, setBuyerEmail] = useState('geral@comercialhmatiasps.com');
  const [buyerPhone, setBuyerPhone] = useState('+244 948 806 673');
  const [payloadSchemaMode, setPayloadSchemaMode] = useState<'nested' | 'flat'>('nested');
  const [submittingRfq, setSubmittingRfq] = useState(false);
  const [submittedRfq, setSubmittedRfq] = useState<any>(null);
  const [rfqError, setRfqError] = useState<string | null>(null);

  // RFQ Manager list
  const [rfqList, setRfqList] = useState<SourcingRequest[]>([]);
  const [selectedRfq, setSelectedRfq] = useState<SourcingRequest | null>(null);
  const [quotePriceKz, setQuotePriceKz] = useState('185000');
  const [quoteDays, setQuoteDays] = useState('2');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [rfqActionFeedback, setRfqActionFeedback] = useState<string | null>(null);
  const [approvedPoLink, setApprovedPoLink] = useState<{ poCode: string; url: string } | null>(null);
  const [rfqSearch, setRfqSearch] = useState('');
  const [rfqStatusFilter, setRfqStatusFilter] = useState<string>('ALL');

  // Website Forms state
  const [formsList, setFormsList] = useState<FormSubmission[]>([]);
  const [formFilterType, setFormFilterType] = useState<string>('ALL');
  const [formsSearch, setFormsSearch] = useState('');
  const [formTypeInput, setFormTypeInput] = useState<'contact' | 'quote' | 'supplier_onboarding' | 'catalog_inquiry'>('quote');
  const [formName, setFormName] = useState('Eng. João Baptista');
  const [formCompany, setFormCompany] = useState('Obras & Infraestruturas Luanda, Lda');
  const [formEmail, setFormEmail] = useState('compras@obrasluanda.ao');
  const [formPhone, setFormPhone] = useState('+244 923 550 110');
  const [formLocation, setFormLocation] = useState('Viana, Luanda');
  const [formSubject, setFormSubject] = useState('Cotação tubo PVC 110mm e acessórios');
  const [formMessage, setFormMessage] = useState('Precisamos de confirmação de stock e prazo para 40 tubos PVC 110mm entrega em Viana.');
  const [formAutoRfq, setFormAutoRfq] = useState(false);
  const [submittingForm, setSubmittingForm] = useState(false);
  const [formFeedback, setFormFeedback] = useState<string | null>(null);
  const [convertingFormId, setConvertingFormId] = useState<string | null>(null);

  // Pedido Comercial (Website Production Form) state
  const [formsPanelMode, setFormsPanelMode] = useState<'commercial_order' | 'generic_form'>('commercial_order');
  const [coName, setCoName] = useState('Henrique Fernandes Matias');
  const [coCompany, setCoCompany] = useState('Prestacao de Servicos e Construcao Civil');
  const [coEmail, setCoEmail] = useState('geral@comercialhmatiasps.com');
  const [coPhone, setCoPhone] = useState('+244948806673');
  const [coServiceArea, setCoServiceArea] = useState('Manutenção de instalações');
  const [coLocation, setCoLocation] = useState('Luanda');
  const [coNeededBy, setCoNeededBy] = useState('Esta semana');
  const [coDescription, setCoDescription] = useState('');
  const [coConsent, setCoConsent] = useState(true);
  const [coStep, setCoStep] = useState<'draft' | 'review' | 'confirmed'>('draft');
  const [coSubmitting, setCoSubmitting] = useState(false);
  const [coError, setCoError] = useState<string | null>(null);
  const [coConfirmation, setCoConfirmation] = useState<any>(null);

  // Opportunities
  const [opportunities, setOpportunities] = useState<any[]>([]);

  // GitHub PR #327 Bridge & Inspector state
  const [repoInput, setRepoInput] = useState('matias500mhf-star/hmatias-website');
  const [prNumberInput, setPrNumberInput] = useState('327');
  const [loadingPr, setLoadingPr] = useState(false);
  const [prError, setPrError] = useState<string | null>(null);
  const [prInspection, setPrInspection] = useState<any>(null);
  const [selectedPrFile, setSelectedPrFile] = useState<any>(null);
  const [rawFilePreview, setRawFilePreview] = useState<any>(null);
  const [loadingRawFile, setLoadingRawFile] = useState(false);
  const [runtimeTargetMode, setRuntimeTargetMode] = useState<'dev_cloud' | 'current_origin'>('dev_cloud');

  useEffect(() => {
    executeSearch();
    loadRfqs();
    loadForms();
    loadOpportunities();
    loadGithubConfig();
  }, []);

  useEffect(() => {
    const rfqEvents = new Set(['new_sourcing_request', 'sourcing_request_updated', 'purchase_order_created']);
    const formEvents = new Set(['new_form_submission']);
    const es = new EventSource('/api/realtime/stream');
    es.onmessage = (evt) => {
      try {
        const packet = JSON.parse(evt.data);
        if (packet?.event && rfqEvents.has(packet.event)) {
          loadRfqs();
        }
        if (packet?.event && formEvents.has(packet.event)) {
          loadForms();
        }
      } catch {
        // ignore non-JSON frames
      }
    };
    return () => {
      es.close();
    };
  }, [formFilterType]);

  const executeSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const [sRes, iRes] = await Promise.all([
        fetch(`/api/search?q=${encodeURIComponent(searchQuery)}&location=${encodeURIComponent(location)}`),
        fetch(`/api/search-intelligence?q=${encodeURIComponent(searchQuery)}&location=${encodeURIComponent(location)}&needed_by=${urgency}`),
      ]);
      if (sRes.ok) setSearchResults(await sRes.json());
      if (iRes.ok) setSearchIntelligence(await iRes.json());
    } catch (e) {
      console.error(e);
    } finally {
      setSearching(false);
    }
  };

  const executeGoogleGrounding = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchQuery).trim();
    if (!q) {
      setGroundingError('Indique um termo de pesquisa para consultar o Google Search ao vivo.');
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
          location,
        }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || !data.ok) {
        setGroundingError(data.error || `Falha na pesquisa ao vivo (HTTP ${res.status}).`);
        setGroundingResult(null);
      } else {
        setGroundingResult(data);
      }
    } catch (e: any) {
      setGroundingError(e?.message || 'Erro de rede ao consultar Google Search Grounding.');
      setGroundingResult(null);
    } finally {
      setGroundingLoading(false);
    }
  };

  const loadRfqs = async () => {
    try {
      const res = await fetch('/api/sourcing-requests');
      if (res.ok) {
        const data = await res.json();
        const requests = data.requests || [];
        setRfqList(requests);
        if (requests.length > 0) {
          setSelectedRfq((prev) => {
            if (!prev) return requests[0];
            return requests.find((r: SourcingRequest) => r.id === prev.id) || requests[0];
          });
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const loadForms = async (typeFilter = formFilterType) => {
    try {
      const qs = typeFilter && typeFilter !== 'ALL' ? `?formType=${encodeURIComponent(typeFilter)}` : '';
      const res = await fetch(`/api/forms/submissions${qs}`);
      if (res.ok) {
        const data = await res.json();
        setFormsList(data.submissions || []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const loadOpportunities = async () => {
    try {
      const res = await fetch('/api/opportunities');
      if (res.ok) {
        const data = await res.json();
        setOpportunities(data.results || data.opportunities || []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const loadGithubConfig = async () => {
    try {
      const res = await fetch('/api/github/config');
      if (res.ok) {
        const data = await res.json();
        const repo = data.config?.repo || 'matias500mhf-star/hmatias-website';
        const pr = String(data.config?.prNumber || 327);
        setRepoInput(repo);
        setPrNumberInput(pr);
        inspectPr(repo, pr);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const inspectPr = async (overrideRepo?: string, overridePr?: string) => {
    const repoToUse = (overrideRepo ?? repoInput).trim();
    const prToUse = (overridePr ?? prNumberInput).trim() || '327';
    if (!repoToUse) {
      setPrError('Indique o repositório público no GitHub (ex.: owner/repositorio ou URL do PR #327).');
      return;
    }
    setLoadingPr(true);
    setPrError(null);
    setRawFilePreview(null);
    try {
      const res = await fetch(`/api/github/pr?repo=${encodeURIComponent(repoToUse)}&pr=${encodeURIComponent(prToUse)}`);
      const data = await res.json();
      if (!res.ok) {
        setPrError(data.error || `Erro HTTP ${res.status}`);
        setPrInspection(null);
      } else {
        setPrInspection(data);
        setSelectedPrFile(data.files?.[0] || null);
      }
    } catch (e: any) {
      setPrError(e.message || 'Falha ao consultar GitHub');
    } finally {
      setLoadingPr(false);
    }
  };

  const handleLoadRawFile = async (filePath: string) => {
    if (!prInspection?.repo) return;
    setLoadingRawFile(true);
    try {
      const ref = prInspection.pr?.head?.sha || prInspection.pr?.head?.ref || 'main';
      const res = await fetch(
        `/api/github/file?repo=${encodeURIComponent(prInspection.repo)}&ref=${encodeURIComponent(ref)}&path=${encodeURIComponent(filePath)}`
      );
      const data = await res.json();
      setRawFilePreview(data);
    } catch (e: any) {
      setRawFilePreview({ ok: false, error: e.message });
    } finally {
      setLoadingRawFile(false);
    }
  };

  const handleSubmitRfq = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingRfq(true);
    setRfqError(null);
    try {
      const clientToken = 'tok_' + Math.random().toString(16).substring(2, 14);
      const payload =
        payloadSchemaMode === 'nested'
          ? {
              client_token: clientToken,
              items: [
                {
                  name: productName,
                  quantity: Number(productQty) || 1,
                  unit: productUnit,
                  category: 'industrial-supply',
                  specification: 'Especificação técnica standard',
                },
              ],
              delivery: {
                location: deliveryLocation,
                urgency: 'urgent',
                needed_by: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
                budget: 250000,
                notes: 'Pedido emitido via esquema aninhado (rfq.js)',
              },
              contact: {
                name: buyerName,
                company: buyerCompany,
                email: buyerEmail,
                phone: buyerPhone,
                buyer_type: 'company',
                channel: 'whatsapp',
              },
              website: '',
              origin: 'source-ao',
              language: 'pt',
            }
          : {
              rfq_version: 1,
              items: [
                {
                  description: productName,
                  specification: 'Especificação técnica standard',
                  quantity: Number(productQty) || 1,
                  unit: productUnit,
                  category: 'industrial-supply',
                },
              ],
              location: deliveryLocation,
              needed_by: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
              urgency: 'urgent',
              intent: 'ready',
              alternatives: 'discuss',
              budget: '250000',
              notes: 'Pedido emitido via formulário HTML plano',
              requester_name: buyerName,
              company: buyerCompany,
              buyer_type: 'company',
              requester_contact: buyerPhone || buyerEmail,
              email: buyerEmail,
              contact_channel: 'whatsapp',
              consent: true,
              website: '',
              origin: 'source-ao',
              language: 'pt',
              client_token: clientToken,
            };

      const res = await fetch('/api/sourcing-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.ok) {
        setSubmittedRfq(data.request);
        await loadRfqs();
      } else {
        setRfqError(data.error || 'Falha ao registar pedido RFQ.');
      }
    } catch (e: any) {
      setRfqError(e.message || 'Erro de rede ao enviar RFQ.');
    } finally {
      setSubmittingRfq(false);
    }
  };

  const handleUpdateRfqStatus = async (status: string, note?: string) => {
    if (!selectedRfq) return;
    setUpdatingStatus(true);
    setRfqActionFeedback(null);
    try {
      const body: any = { status, note };
      if (status === 'proposal_ready') {
        body.proposal = {
          id: `prop_${Date.now()}`,
          supplier_name: 'HMATIAS Supply & Parceiros Angola',
          total_kz: Number(quotePriceKz) || 150000,
          lead_time_days: Number(quoteDays) || 2,
          issued_at: new Date().toISOString(),
          status: 'presented',
        };
      }

      const res = await fetch(`/api/sourcing-requests/${selectedRfq.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        const updated = await res.json();
        setSelectedRfq(updated.request);
        setRfqActionFeedback(`Estado atualizado para "${status.replace(/_/g, ' ')}".`);
        await loadRfqs();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleApproveProposal = async (proposalIndex: number) => {
    if (!selectedRfq) return;
    setUpdatingStatus(true);
    setRfqActionFeedback(null);
    try {
      const res = await fetch(`/api/sourcing-requests/${encodeURIComponent(selectedRfq.id)}/approve-proposal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposalIndex }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setSelectedRfq(data.request);
        const poCode = data.purchase_order?.po_code;
        const poToken = data.purchase_order?.client_token;
        if (poCode && poToken) {
          setApprovedPoLink({
            poCode,
            url: `${window.location.origin}/?preview=portal&po=${encodeURIComponent(poCode)}&token=${encodeURIComponent(poToken)}`,
          });
        }
        setRfqActionFeedback(
          lang === 'en'
            ? `Proposal approved. PO ${poCode} issued (Token: ${poToken}).`
            : `Proposta aprovada. Ordem de Compra ${poCode} emitida (Token: ${poToken}).`
        );
        await loadRfqs();
      } else {
        setRfqActionFeedback(data.error || 'Erro ao aprovar proposta.');
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSubmitWebsiteForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingForm(true);
    setFormFeedback(null);
    try {
      const res = await fetch('/api/forms/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formType: formTypeInput,
          sourcePage: '/source-ao/index.html',
          name: formName,
          company: formCompany,
          email: formEmail,
          phone: formPhone,
          location: formLocation,
          subject: formSubject,
          message: formMessage,
          autoCreateRfq: formAutoRfq,
          website: '',
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setFormFeedback(
          data.rfq
            ? `Formulário ${data.submission.reference} registado e convertido automaticamente para ${data.rfq.reference}.`
            : `Formulário ${data.submission.reference} registado na caixa de entrada.`
        );
        await loadForms();
        if (data.rfq) await loadRfqs();
      } else {
        setFormFeedback(data.error || 'Erro ao submeter formulário.');
      }
    } catch (e: any) {
      setFormFeedback(e.message || 'Erro de rede.');
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleConvertFormToRfq = async (formId: string) => {
    setConvertingFormId(formId);
    try {
      const res = await fetch(`/api/forms/submissions/${formId}/convert-to-rfq`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setFormFeedback(`Formulário convertido em ${data.rfq.reference}.`);
        await Promise.all([loadForms(), loadRfqs()]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setConvertingFormId(null);
    }
  };

  const handleUpdateFormStatus = async (formId: string, status: FormSubmission['status']) => {
    try {
      const res = await fetch(`/api/forms/submissions/${formId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await loadForms();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handlePrepareCommercialOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setCoError(null);
    if (!coName.trim() || !coPhone.trim() || !coServiceArea.trim() || !coLocation.trim() || !coDescription.trim()) {
      setCoError('Preencha todos os campos obrigatórios: Nome, Telefone / WhatsApp, Área de serviço, Local da obra / entrega e Descrição do pedido.');
      return;
    }
    if (!coConsent) {
      setCoError('É obrigatório autorizar a HMATIAS a registar este pedido nos termos da Política de Privacidade.');
      return;
    }
    if (/(iban\b|ao06\d{4}|palavra[- ]?passe|password\s*[:=]|pin\s*[:=])/i.test(coDescription)) {
      setCoError('Não inclua palavras-passe, dados bancários ou documentos de identificação na descrição do pedido.');
      return;
    }
    setCoStep('review');
  };

  const handleConfirmCommercialOrder = async () => {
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
          sourcePage: '/pedido-comercial',
          website: '',
        }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || !data.ok || !data.confirmed) {
        setCoError(data.error || `Falha ao confirmar pedido comercial (HTTP ${res.status}).`);
        return;
      }
      setCoConfirmation(data);
      setCoStep('confirmed');
      await Promise.all([loadForms(), loadRfqs()]);
    } catch (e: any) {
      setCoError(e?.message || 'Erro de rede ao registar pedido comercial.');
    } finally {
      setCoSubmitting(false);
    }
  };

  const handleResetCommercialOrder = () => {
    setCoConfirmation(null);
    setCoError(null);
    setCoDescription('');
    setCoStep('draft');
  };

  const activeDevBase = runtimeTargetMode === 'dev_cloud' ? DEV_ENVIRONMENT_URL : window.location.origin;

  const runtimeSnippet = `// source-ao/runtime-config.js (Ambiente de Desenvolvimento / PR #327)
(() => {
  'use strict';
  window.SOURCE_AO_RUNTIME = Object.freeze({
    environment: 'development',
    pr: ${prNumberInput || 327},
    apiBase: "${activeDevBase}"
  });
})();`;

  const formsBridgeSnippet = `// Integração oficial: Pedido Comercial + Formulários do Site (substitui modo pré-visualização)
async function submitPedidoComercial(payload) {
  const apiBase = window.SOURCE_AO_RUNTIME?.apiBase || "${activeDevBase}";
  const res = await fetch(apiBase + '/api/sourcing/commercial-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nome: payload.nome,
      empresa: payload.empresa,
      email: payload.email,
      telefone: payload.telefone,
      area_servico: payload.area_servico,
      local: payload.local,
      prazo: payload.prazo,
      descricao: payload.descricao,
      consent: Boolean(payload.consent),
      sourcePage: window.location.pathname
    })
  });
  const data = await res.json();
  if (!res.ok || !data.confirmed) throw new Error(data.error || 'Falha no registo');
  // A referência só é apresentada após confirmação do servidor:
  return { reference: data.reference, trackingPath: data.trackingPath, notice: data.notice };
}

async function submitSourceAoForm(formElement) {
  const apiBase = window.SOURCE_AO_RUNTIME?.apiBase || "${activeDevBase}";
  const data = Object.fromEntries(new FormData(formElement).entries());
  const res = await fetch(apiBase + '/api/website-leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'contact',
      name: data.nome || data.name,
      company: data.empresa || data.company,
      email: data.email,
      phone: data.telefone || data.phone,
      service: data.servico || data.service,
      location: data.location,
      details: data.mensagem || data.details,
      consent: true
    })
  });
  return res.json();
}`;

  const pr327WebsitePatch = `# Alterações necessárias no repositório matias500mhf-star/hmatias-website (branch do PR #327)
# 1) source-ao/runtime-config.js — apontar para este backend em vez do worker fixo:
window.SOURCE_AO_RUNTIME = Object.freeze({
  environment: 'staging',
  pr: 327,
  apiBase: "${activeDevBase}"
});

# 2) website-lead-intake.js — corrigir stagingPreviewHost (sem 'https://') e aceitar apiBase de desenvolvimento:
#    - Linha 11: const stagingPreviewHost = 'hmatias-pr327-validation.onrender.com';
#    - Permitir window.HMATIAS_WEBSITE_LEADS_RUNTIME = { environment: 'staging', apiBase: "${activeDevBase}" }
#    - Este backend já responde a GET /ready, GET /api/website-leads/config e POST /api/website-leads ({ saved: true, reference: "HM-YYYYMMDD-XXXXXXXX" })

# 3) platform/astro-preview — desativar modo "Ambiente de pré-visualização":
#    Definir PUBLIC_INDEXING_ENABLED=true ou em ContactForm.astro usar:
#    const isPreview = false; // quando window.SOURCE_AO_RUNTIME.apiBase estiver configurado`;

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start space-x-3.5">
          <div className="p-2.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
              <span>SOURCE AO by HMATIAS</span>
              <span className="text-slate-600">·</span>
              <span className="text-cyan-400">Angola</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300 font-mono lowercase">dev gateway v2.9.0</span>
            </div>
            <h2 className="text-base font-bold text-white mt-1">
              Motor Oficial de Sourcing, RFQ, Formulários &amp; Ponte PR #327
            </h2>
            <p className="text-xs text-slate-400 max-w-2xl mt-0.5 leading-relaxed">
              Alinhado com <code className="text-cyan-300 font-mono">comercialhmatiasps.com/source-ao/index.html</code> — unifica pesquisa técnica, pedidos RFQ, captura de formulários do site e inspeção do PR #327 do GitHub.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <button
            type="button"
            onClick={toggleLang}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-mono font-semibold transition whitespace-nowrap shrink-0"
            title="Switch PT / EN"
          >
            {lang === 'pt' ? 'PT → EN' : 'EN → PT'}
          </button>
          <button
            onClick={() => {
              setFormsPanelMode('commercial_order');
              setSubTab('forms');
            }}
            className="flex-1 md:flex-initial px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center justify-center space-x-1.5 transition whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Commercial Order' : 'Pedido Comercial (Site)'}</span>
          </button>
          <button
            onClick={() => setSubTab('runtime')}
            className="flex-1 md:flex-initial px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center justify-center space-x-1.5 transition whitespace-nowrap shrink-0"
          >
            <GitPullRequest className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'PR #327 Bridge' : 'Ligar PR #327 em Dev'}</span>
          </button>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-2 text-xs">
        {[
          { id: 'executive', label: lang === 'en' ? '0. Executive KPIs' : '0. Painel Executivo' },
          { id: 'search', label: lang === 'en' ? '1. Technical Search' : '1. Pesquisa Técnica', count: searchResults?.matches?.length },
          { id: 'rfq', label: lang === 'en' ? '2. RFQ Simulator' : '2. Simulador RFQ' },
          { id: 'rfq_manager', label: lang === 'en' ? '3. RFQ Manager' : '3. Gestão RFQ (HMATIAS)', count: rfqList.length },
          { id: 'forms', label: lang === 'en' ? '4. Orders & Forms' : '4. Pedido Comercial & Formulários', count: formsList.length },
          { id: 'opportunities', label: lang === 'en' ? '5. Angola Radar' : '5. Radar Angola', count: opportunities.length },
          { id: 'runtime', label: lang === 'en' ? '6. PR #327 & Runtime' : '6. PR #327 & Runtime Dev' },
          { id: 'partners_po', label: lang === 'en' ? '7. Partners & POs' : '7. Parceiros & POs' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSubTab(tab.id as any)}
            className={`px-3 py-1.5 rounded-lg font-medium transition flex items-center space-x-1.5 ${
              subTab === tab.id
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="text-slate-400 text-[11px] font-mono tabular-nums">({tab.count})</span>
            )}
          </button>
        ))}
      </div>

      {/* 0. PAINEL EXECUTIVO COMERCIAL */}
      {subTab === 'executive' && (
        <ExecutiveDashboardPanel lang={lang} rfqList={rfqList} />
      )}

      {/* 1. PESQUISA TÉCNICA & INTELIGÊNCIA */}
      {subTab === 'search' && (
        <div className="space-y-5">
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="font-semibold text-white text-sm">Pesquisa Técnica em Tempo Real (<code className="text-cyan-300 font-mono text-xs">/api/search</code>)</h3>
            <p className="text-xs text-slate-400">
              Interpreta produto, aliases, especificações (mm, BTU, %, L), quantidade e urgência, separando descoberta de confirmação comercial.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                executeSearch();
              }}
              className="flex flex-col sm:flex-row items-center gap-2"
            >
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ex.: cinta PP 9 mm, 1 rolo, urgente…"
                  className="w-full bg-slate-950 border border-slate-700 pl-9 pr-3 py-2 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full sm:w-36 bg-slate-950 border border-slate-700 px-3 py-2 rounded-lg text-xs text-white"
              >
                <option value="Luanda">Luanda</option>
                <option value="Angola">Angola Geral</option>
                <option value="Benguela">Benguela</option>
                <option value="Huambo">Huambo</option>
              </select>

              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
                className="w-full sm:w-36 bg-slate-950 border border-slate-700 px-3 py-2 rounded-lg text-xs text-white"
              >
                <option value="normal">Normal</option>
                <option value="urgent">Urgente</option>
                <option value="this week">Esta semana</option>
              </select>

              <button
                type="submit"
                disabled={searching}
                className="w-full sm:w-auto px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center space-x-1.5 transition whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{searching ? 'Pesquisando...' : 'Pesquisar Catálogo'}</span>
              </button>

              <button
                type="button"
                disabled={groundingLoading}
                onClick={() => executeGoogleGrounding()}
                className="w-full sm:w-auto px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center space-x-1.5 transition whitespace-nowrap shrink-0"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{groundingLoading ? 'Consultando Web...' : 'Google Search ao Vivo'}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
              <span className="text-[11px]">Exemplos rápidos:</span>
              {['cinta PP 9mm 1 rolo urgente', 'formol 37% 1L urgente', 'ar condicionado 24000 BTU', 'tubo pvc', 'cimento'].map(
                (term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setSearchQuery(term);
                      setTimeout(executeSearch, 50);
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] border border-slate-700 transition"
                  >
                    {term}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Live Google Search Grounding Panel (gemini-4-hydrogen) */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
                <h4 className="font-semibold text-white text-sm">
                  Verificação de Mercado &amp; Fornecedores na Web (Google Search Grounding)
                </h4>
              </div>
              <div className="flex items-center space-x-2 text-[11px] font-mono text-slate-400">
                <span>gemini-4-hydrogen</span>
                <span>·</span>
                <span>{location}, Angola</span>
              </div>
            </div>

            {!groundingLoading && !groundingError && !groundingResult && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 text-xs text-slate-400">
                <p>
                  Consulte resultados atualizados da Web sobre disponibilidade, especificações técnicas, normas e fornecedores em Angola para <span className="text-slate-200 font-medium">{searchQuery || 'o material selecionado'}</span>.
                </p>
                <button
                  type="button"
                  onClick={() => executeGoogleGrounding()}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 font-semibold whitespace-nowrap shrink-0 transition"
                >
                  Executar Google Search
                </button>
              </div>
            )}

            {groundingLoading && (
              <div className="py-4 flex items-center space-x-2.5 text-xs text-cyan-300">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>A consultar Google Search em tempo real para {location}, Angola...</span>
              </div>
            )}

            {groundingError && (
              <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800 text-xs text-rose-300 flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{groundingError}</span>
              </div>
            )}

            {groundingResult && (
              <div className="space-y-3 pt-1">
                <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                  {groundingResult.summary}
                </div>

                {Array.isArray(groundingResult.sources) && groundingResult.sources.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                      Fontes Web Verificadas ({groundingResult.sources.length})
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {groundingResult.sources.map((src: { title?: string; url: string }, idx: number) => (
                        <a
                          key={idx}
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-cyan-500/50 transition flex items-center justify-between gap-2 text-xs group"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-cyan-300 group-hover:underline truncate">
                              {src.title || src.url}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 truncate">{src.url}</div>
                          </div>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-cyan-300 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {searchIntelligence?.plan && (
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center space-x-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
                    Plano de Inteligência Técnica
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-200 font-medium">
                    {searchIntelligence.plan.interpretation?.label_pt}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-cyan-300">
                  Prazo estimado: {searchIntelligence.plan.angola_focus?.lead_time_estimated || '24–48 horas'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] font-mono text-slate-400">
                {searchIntelligence.plan.query_variants?.map((v: string, i: number) => (
                  <span key={i} className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800">
                    {v}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Fornecedores e Produtos Verificados em Angola ({searchResults?.matches?.length || 0})
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {searchResults?.matches?.map((m: MatchItem, idx: number) => {
                const isConfirmed = m.status === 'in_stock_confirmed' || m.status === 'supplier_confirmed';
                return (
                  <div
                    key={idx}
                    className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 transition space-y-2.5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white text-xs">{m.item.name_pt || m.item.name}</span>
                        <span className={`text-[10px] font-mono uppercase font-semibold ${isConfirmed ? 'text-emerald-400' : 'text-cyan-400'}`}>
                          {m.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">{m.item.specification}</p>

                      {m.supplier && (
                        <div className="mt-2.5 pt-2 border-t border-slate-800/80 text-[11px] space-y-1">
                          <div className="flex items-center space-x-1.5 text-slate-200 font-medium">
                            <Building2 className="w-3.5 h-3.5 text-cyan-400" />
                            <span>{m.supplier.name}</span>
                          </div>
                          <div className="flex items-center space-x-3 text-slate-400 text-[11px]">
                            <span className="flex items-center space-x-1">
                              <MapPin className="w-3 h-3" />
                              <span>{m.supplier.location}</span>
                            </span>
                            <span className="font-mono">{m.supplier.phone}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-mono tabular-nums">Confiança: {m.score}%</span>
                      <button
                        onClick={() => {
                          setProductName(m.item.name_pt || m.item.name);
                          setSubTab('rfq');
                        }}
                        className="text-cyan-400 hover:underline flex items-center space-x-1"
                      >
                        <span>Pedir Cotação RFQ</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. SIMULADOR RFQ (rfq.html) */}
      {subTab === 'rfq' && (
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-white text-sm">Simulador de Pedido de Cotação RFQ (<code className="text-cyan-300 font-mono text-xs">/api/sourcing-requests</code>)</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Valida tanto o esquema aninhado do <code className="text-slate-300">rfq.js</code> como campos planos de formulários HTML do site.
              </p>
            </div>
            <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setPayloadSchemaMode('nested')}
                className={`px-2.5 py-1 rounded-md transition ${payloadSchemaMode === 'nested' ? 'bg-cyan-500/20 text-cyan-300 font-semibold' : 'text-slate-400'}`}
              >
                Esquema rfq.js (Aninhado)
              </button>
              <button
                type="button"
                onClick={() => setPayloadSchemaMode('flat')}
                className={`px-2.5 py-1 rounded-md transition ${payloadSchemaMode === 'flat' ? 'bg-cyan-500/20 text-cyan-300 font-semibold' : 'text-slate-400'}`}
              >
                Formulário Plano
              </button>
            </div>
          </div>

          {rfqError && (
            <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800 text-xs text-rose-300 flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{rfqError}</span>
            </div>
          )}

          {submittedRfq ? (
            <div className="p-4 bg-emerald-950/40 border border-emerald-800 rounded-xl space-y-3">
              <div className="flex items-center space-x-2 text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
                <span className="font-bold text-sm">Pedido RFQ Registado e Persistido com Sucesso</span>
              </div>
              <div className="text-xs text-slate-300 space-y-1 font-mono">
                <div>Referência: <strong className="text-white">{submittedRfq.reference}</strong></div>
                <div>ID: <span className="text-cyan-300">{submittedRfq.id}</span></div>
                <div>Tracking Privado: <span className="text-slate-400 select-all">{submittedRfq.status_path}</span></div>
              </div>

              <div className="flex items-center space-x-2 pt-2">
                <button
                  onClick={() => {
                    setSubmittedRfq(null);
                    setSubTab('rfq_manager');
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Abrir no Gestor de RFQs
                </button>
                <button
                  onClick={() => setSubmittedRfq(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
                >
                  Criar Novo Pedido
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitRfq} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="text-[11px] text-slate-400 block mb-1">Produto / Material Requerido *</label>
                  <input
                    type="text"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-700 px-3 py-1.5 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Quantidade &amp; Unidade *</label>
                  <div className="flex space-x-1.5">
                    <input
                      type="number"
                      value={productQty}
                      onChange={(e) => setProductQty(e.target.value)}
                      className="w-20 bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-xs text-white tabular-nums"
                    />
                    <input
                      type="text"
                      value={productUnit}
                      onChange={(e) => setProductUnit(e.target.value)}
                      className="flex-1 bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-xs text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Local de Entrega em Angola *</label>
                  <input
                    type="text"
                    value={deliveryLocation}
                    onChange={(e) => setDeliveryLocation(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-700 px-3 py-1.5 rounded-lg text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Empresa / Comprador *</label>
                  <input
                    type="text"
                    value={buyerCompany}
                    onChange={(e) => setBuyerCompany(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-700 px-3 py-1.5 rounded-lg text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Contacto (Nome) *</label>
                  <input
                    type="text"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-700 px-3 py-1.5 rounded-lg text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Email *</label>
                  <input
                    type="email"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-700 px-3 py-1.5 rounded-lg text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Telefone / WhatsApp Angola *</label>
                  <input
                    type="text"
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-700 px-3 py-1.5 rounded-lg text-xs text-white font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingRfq}
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-bold flex items-center justify-center space-x-2 transition"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingRfq ? 'Enviando Pedido...' : 'Enviar Pedido RFQ (POST /api/sourcing-requests)'}</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* 3. GESTÃO DE PEDIDOS RFQ (HMATIAS COMMERCIAL DESK) */}
      {subTab === 'rfq_manager' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-white text-xs uppercase tracking-wider">
                {lang === 'en' ? 'Persisted RFQs' : 'Pedidos RFQ Persistidos'} ({rfqList.length})
              </h3>
              <div className="flex items-center gap-2">
                <a
                  href={`/api/sourcing-requests/export${rfqStatusFilter !== 'ALL' ? `?status=${encodeURIComponent(rfqStatusFilter)}` : ''}`}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1"
                >
                  <FileSpreadsheet className="w-3 h-3 text-amber-400" />
                  <span>CSV</span>
                </a>
                <button onClick={loadRfqs} className="text-cyan-400 hover:underline text-xs flex items-center space-x-1">
                  <RefreshCw className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Refresh' : 'Atualizar'}</span>
                </button>
              </div>
            </div>

            {/* RFQ Search & Status Filter */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={rfqSearch}
                  onChange={(e) => setRfqSearch(e.target.value)}
                  placeholder={lang === 'en' ? 'Search ref, buyer, item, location...' : 'Pesquisar ref., cliente, item ou local...'}
                  className="w-full bg-slate-950 border border-slate-700 pl-8 pr-3 py-1.5 rounded-lg text-xs text-white placeholder-slate-500"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {[
                  { id: 'ALL', label: lang === 'en' ? 'All' : 'Todos' },
                  { id: 'received', label: lang === 'en' ? 'Received' : 'Recebido' },
                  { id: 'checking_suppliers', label: lang === 'en' ? 'Sourcing' : 'Em cotação' },
                  { id: 'proposal_ready', label: lang === 'en' ? 'Proposal' : 'Proposta' },
                  { id: 'awarded', label: lang === 'en' ? 'Awarded' : 'Adjudicada' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRfqStatusFilter(opt.id)}
                    className={`px-2 py-1 rounded text-[10px] font-semibold border transition ${
                      rfqStatusFilter === opt.id
                        ? 'bg-cyan-600/20 border-cyan-500 text-cyan-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {(() => {
                const q = rfqSearch.trim().toLowerCase();
                const filteredRfqs = rfqList.filter((rfq) => {
                  if (rfqStatusFilter !== 'ALL' && rfq.status !== rfqStatusFilter) return false;
                  if (!q) return true;
                  return (
                    rfq.reference.toLowerCase().includes(q) ||
                    (rfq.contact?.name || '').toLowerCase().includes(q) ||
                    (rfq.contact?.company || '').toLowerCase().includes(q) ||
                    (rfq.delivery?.location || '').toLowerCase().includes(q) ||
                    (rfq.items?.[0]?.name || rfq.items?.[0]?.description || '').toLowerCase().includes(q)
                  );
                });
                if (filteredRfqs.length === 0) {
                  return (
                    <div className="py-8 text-center text-xs text-slate-500">
                      {lang === 'en' ? 'No RFQs match the selected filter.' : 'Nenhum RFQ corresponde ao filtro selecionado.'}
                    </div>
                  );
                }
                return filteredRfqs.map((rfq) => (
                  <div
                    key={rfq.id}
                    onClick={() => {
                      setSelectedRfq(rfq);
                      setRfqActionFeedback(null);
                      setApprovedPoLink(null);
                    }}
                    className={`p-3 rounded-lg border text-xs cursor-pointer transition ${
                      selectedRfq?.id === rfq.id
                        ? 'bg-cyan-950/50 border-cyan-500 text-white'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-400 font-mono">{rfq.reference}</span>
                      <span
                        className={`text-[10px] uppercase font-mono font-semibold ${
                          rfq.status === 'proposal_ready' || rfq.status === 'quoted' || rfq.status === 'awarded'
                            ? 'text-emerald-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {rfq.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="font-medium text-white mt-1">
                      {rfq.items?.[0]?.name || rfq.items?.[0]?.description || 'Materiais Diversos'}{' '}
                      <span className="text-slate-400 font-mono tabular-nums">
                        ({rfq.items?.[0]?.quantity} {rfq.items?.[0]?.unit})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center justify-between mt-1">
                      <span>{rfq.contact?.company || rfq.contact?.name}</span>
                      <span>{rfq.delivery?.location}</span>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>

          <div className="lg:col-span-7 bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
            {selectedRfq ? (
              <>
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400">Dossiê RFQ</span>
                    <h3 className="font-bold text-white text-base font-mono">{selectedRfq.reference}</h3>
                  </div>
                  <div className="text-right text-[11px] text-slate-400">
                    <div className="tabular-nums">Criado: {new Date(selectedRfq.created_at).toLocaleDateString('pt-PT')}</div>
                    <div className="text-cyan-400 font-mono text-[10px]">{selectedRfq.id}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-b border-slate-800 pb-3">
                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase">Cliente / Comprador</span>
                    <strong className="text-white">{selectedRfq.contact?.company || selectedRfq.contact?.name}</strong>
                    <div className="text-slate-400 text-[11px]">
                      {selectedRfq.contact?.phone} · {selectedRfq.contact?.email}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase">Entrega &amp; Urgência</span>
                    <strong className="text-white">{selectedRfq.delivery?.location}</strong>
                    <div className="text-amber-400 text-[11px] uppercase font-mono">{selectedRfq.delivery?.urgency}</div>
                  </div>
                </div>

                {/* Workflow Actions */}
                <div className="bg-slate-950 rounded-lg border border-slate-800 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      {lang === 'en' ? 'HMATIAS Commercial Actions' : 'Ações Comerciais da HMATIAS'}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {rfqActionFeedback && <span className="text-[11px] text-emerald-400">{rfqActionFeedback}</span>}
                      {approvedPoLink && (
                        <button
                          type="button"
                          onClick={() => copyToClipboard(approvedPoLink.url, `appr_po_lnk_${approvedPoLink.poCode}`)}
                          className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          {copiedKey === `appr_po_lnk_${approvedPoLink.poCode}` ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Link2 className="w-3 h-3" />
                          )}
                          <span>
                            {copiedKey === `appr_po_lnk_${approvedPoLink.poCode}`
                              ? lang === 'en' ? 'PO Link Copied' : 'Link PO Copiado'
                              : lang === 'en' ? `Copy ${approvedPoLink.poCode} Link` : `Copiar Link ${approvedPoLink.poCode}`}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      disabled={updatingStatus}
                      onClick={() => handleUpdateRfqStatus('validating_specs', 'A equipa técnica está a validar especificações com armazéns.')}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs"
                    >
                      Validar Especificação
                    </button>
                    <button
                      disabled={updatingStatus}
                      onClick={() => handleUpdateRfqStatus('checking_suppliers', 'A contactar fornecedores em Viana e Cacuaco.')}
                      className="px-2.5 py-1 rounded bg-indigo-950 hover:bg-indigo-900 disabled:opacity-50 border border-indigo-800 text-indigo-300 text-xs"
                    >
                      Consultar Fornecedores
                    </button>
                    <button
                      disabled={updatingStatus}
                      onClick={() => handleUpdateRfqStatus('proposal_ready', 'Proposta comercial formal preparada e disponível para o cliente.')}
                      className="px-2.5 py-1 rounded bg-emerald-950 hover:bg-emerald-900 disabled:opacity-50 border border-emerald-800 text-emerald-300 text-xs font-semibold"
                    >
                      Emitir Proposta Comercial
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-xs">
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Valor da Proposta (Kz)</label>
                      <input
                        type="number"
                        value={quotePriceKz}
                        onChange={(e) => setQuotePriceKz(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 px-2 py-1 rounded text-white font-mono tabular-nums text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Prazo de Entrega (Dias úteis)</label>
                      <input
                        type="number"
                        value={quoteDays}
                        onChange={(e) => setQuoteDays(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 px-2 py-1 rounded text-white font-mono tabular-nums text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => exportOrderReceiptPdf(selectedRfq)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/?preview=portal&track=${encodeURIComponent(selectedRfq.reference)}`;
                        copyToClipboard(url, `rfq_lnk_${selectedRfq.id}`);
                      }}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs flex items-center gap-1"
                    >
                      {copiedKey === `rfq_lnk_${selectedRfq.id}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Link2 className="w-3 h-3" />}
                      <span>{copiedKey === `rfq_lnk_${selectedRfq.id}` ? (lang === 'en' ? 'Link Copied' : 'Link Copiado') : (lang === 'en' ? 'Direct Link' : 'Link Direto')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/?preview=portal&track=${encodeURIComponent(selectedRfq.reference)}`;
                        const txt = `HMATIAS Source AO · ${selectedRfq.reference}\nCliente: ${selectedRfq.contact?.name}${selectedRfq.contact?.company ? ` (${selectedRfq.contact.company})` : ''}\nLocal: ${selectedRfq.delivery?.location}\nEstado: ${selectedRfq.status}\nAcompanhar: ${url}`;
                        copyToClipboard(txt, `rfq_sum_${selectedRfq.id}`);
                      }}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center gap-1"
                    >
                      {copiedKey === `rfq_sum_${selectedRfq.id}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === `rfq_sum_${selectedRfq.id}` ? (lang === 'en' ? 'Copied' : 'Copiado') : (lang === 'en' ? 'Copy' : 'Copiar')}</span>
                    </button>
                    <a
                      href={`https://wa.me/244948806673?text=${encodeURIComponent(`HMATIAS Source AO · ${selectedRfq.reference}\nCliente: ${selectedRfq.contact?.name}\nLocal: ${selectedRfq.delivery?.location}\nEstado: ${selectedRfq.status}\nAcompanhar: ${window.location.origin}/?preview=portal&track=${encodeURIComponent(selectedRfq.reference)}`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800 text-emerald-300 text-xs flex items-center gap-1"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                    <a
                      href={`mailto:${selectedRfq.contact?.email || 'geral@comercialhmatiasps.com'}?subject=${encodeURIComponent(`HMATIAS ${selectedRfq.reference}`)}&body=${encodeURIComponent(`Referência: ${selectedRfq.reference}\nEstado: ${selectedRfq.status}\nLocal: ${selectedRfq.delivery?.location}\nAcompanhar: ${window.location.origin}/?preview=portal&track=${encodeURIComponent(selectedRfq.reference)}`)}`}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs flex items-center gap-1"
                    >
                      <Mail className="w-3 h-3" />
                      <span>E-mail</span>
                    </a>
                  </div>
                </div>

                {/* Issued Proposals */}
                {selectedRfq.proposals && selectedRfq.proposals.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold text-emerald-400 block">
                      {lang === 'en' ? 'Issued Proposals' : 'Propostas Emitidas'}
                    </span>
                    {selectedRfq.proposals.map((p, idx) => (
                      <div key={idx} className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-800/50 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-white">{p.supplier_name}</div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {lang === 'en' ? 'Lead time' : 'Prazo'}: {p.lead_time_days} {lang === 'en' ? 'business days' : 'dias úteis'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-emerald-400 tabular-nums">
                            {Number(p.total_kz).toLocaleString('pt-PT')} Kz
                          </span>
                          {selectedRfq.status !== 'awarded' && (
                            <button
                              type="button"
                              disabled={updatingStatus}
                              onClick={() => handleApproveProposal(idx)}
                              className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-[11px] font-bold transition whitespace-nowrap"
                            >
                              {lang === 'en' ? 'Approve & Issue PO' : 'Aprovar & Emitir PO'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Timeline */}
                <div>
                  <span className="text-xs font-semibold text-slate-400 block mb-2">Linha do Tempo de Acompanhamento</span>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {selectedRfq.timeline?.map((entry, i) => (
                      <div key={i} className="py-1.5 px-2.5 rounded bg-slate-950 border border-slate-800 text-xs">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-cyan-400">{entry.title_pt}</span>
                          <span className="text-slate-500 font-mono tabular-nums">
                            {new Date(entry.timestamp).toLocaleTimeString('pt-PT')}
                          </span>
                        </div>
                        <p className="text-slate-300 text-[11px] mt-0.5">{entry.description_pt}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-24 text-center text-slate-500 text-xs">
                Selecione um pedido RFQ à esquerda para gerir o estado comercial
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. PEDIDO COMERCIAL & FORMULÁRIOS DO SITE (REGISTO REAL + CONVERSÃO RFQ) */}
      {subTab === 'forms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Panel: Pedido Comercial (Produção) OR Formulário Genérico */}
          <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-sm tracking-tight">
                  {formsPanelMode === 'commercial_order' ? 'PEDIDO COMERCIAL' : 'Formulário Genérico do Site'}
                </h3>
                <p className="text-[11px] text-emerald-400 font-medium mt-0.5">
                  Registo ativo em backend persistente (não é pré-visualização)
                </p>
              </div>
              <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px] shrink-0">
                <button
                  type="button"
                  onClick={() => setFormsPanelMode('commercial_order')}
                  className={`px-2.5 py-1 rounded-md transition whitespace-nowrap ${
                    formsPanelMode === 'commercial_order'
                      ? 'bg-cyan-500/20 text-cyan-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Pedido Comercial
                </button>
                <button
                  type="button"
                  onClick={() => setFormsPanelMode('generic_form')}
                  className={`px-2.5 py-1 rounded-md transition whitespace-nowrap ${
                    formsPanelMode === 'generic_form'
                      ? 'bg-cyan-500/20 text-cyan-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Outro Formulário
                </button>
              </div>
            </div>

            {formsPanelMode === 'commercial_order' ? (
              <div className="space-y-4 text-xs">
                <p className="text-slate-300 leading-relaxed">
                  Submeta o seu pedido comercial. Indique a área de serviço, a localização e o prazo pretendido. Nos pedidos de fornecimento, identifique o produto, a quantidade, a unidade e a especificação técnica. <span className="text-amber-300">Não inclua palavras-passe, dados bancários ou documentos de identificação.</span>
                </p>

                {coError && (
                  <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800 text-xs text-rose-300 flex items-start space-x-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{coError}</span>
                  </div>
                )}

                {coStep === 'confirmed' && coConfirmation ? (
                  <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800 space-y-3">
                    <div className="flex items-center space-x-2 text-emerald-400">
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <span className="font-bold text-sm">Pedido Comercial Registado e Confirmado</span>
                    </div>

                    <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5 font-mono text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Referência RFQ:</span>
                        <strong className="text-amber-400 tabular-nums">{coConfirmation.reference}</strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Registo Formulário:</span>
                        <span className="text-cyan-300 tabular-nums">{coConfirmation.formReference}</span>
                      </div>
                      <div className="pt-1 border-t border-slate-800 text-[11px] text-slate-400 break-all">
                        Tracking: <span className="text-slate-300 select-all">{coConfirmation.trackingPath}</span>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {coConfirmation.notice}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setSubTab('rfq_manager')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                      >
                        Acompanhar na Gestão RFQ
                      </button>
                      <button
                        type="button"
                        onClick={handleResetCommercialOrder}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                      >
                        Submeter Novo Pedido
                      </button>
                    </div>
                  </div>
                ) : coStep === 'review' ? (
                  <div className="p-4 rounded-xl bg-slate-950 border border-cyan-500/40 space-y-3">
                    <div className="font-semibold text-white text-sm">
                      Revisão do Pedido Antes do Registo
                    </div>
                    <div className="space-y-1.5 text-xs text-slate-300 border-y border-slate-800 py-3">
                      <div><span className="text-slate-500">Nome:</span> {coName}</div>
                      {coCompany && <div><span className="text-slate-500">Empresa:</span> {coCompany}</div>}
                      <div><span className="text-slate-500">E-mail / Tel:</span> {coEmail || '—'} · <span className="font-mono">{coPhone}</span></div>
                      <div><span className="text-slate-500">Área de serviço:</span> <strong className="text-cyan-300">{coServiceArea}</strong></div>
                      <div><span className="text-slate-500">Local da obra / entrega:</span> {coLocation}</div>
                      <div><span className="text-slate-500">Prazo pretendido:</span> {coNeededBy || 'A confirmar'}</div>
                      <div className="pt-1">
                        <span className="text-slate-500 block">Descrição do pedido:</span>
                        <div className="mt-1 p-2 rounded bg-slate-900 border border-slate-800 text-slate-200 whitespace-pre-wrap">
                          {coDescription}
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      A referência só é apresentada após confirmação do registo. O registo não constitui cotação, confirmação de disponibilidade ou aceitação de encomenda.
                    </p>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={coSubmitting}
                        onClick={handleConfirmCommercialOrder}
                        className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold flex items-center justify-center space-x-1.5 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{coSubmitting ? 'Registando...' : 'Confirmar e Registar Pedido'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={coSubmitting}
                        onClick={() => setCoStep('draft')}
                        className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                      >
                        Editar
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handlePrepareCommercialOrder} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] text-slate-300 block mb-1">Nome *</label>
                        <input
                          type="text"
                          required
                          value={coName}
                          onChange={(e) => setCoName(e.target.value)}
                          placeholder="Nome completo"
                          className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-300 block mb-1">Empresa</label>
                        <input
                          type="text"
                          value={coCompany}
                          onChange={(e) => setCoCompany(e.target.value)}
                          placeholder="Nome da empresa"
                          className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] text-slate-300 block mb-1">E-mail profissional</label>
                        <input
                          type="email"
                          value={coEmail}
                          onChange={(e) => setCoEmail(e.target.value)}
                          placeholder="geral@empresa.com"
                          className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-300 block mb-1">Telefone / WhatsApp *</label>
                        <input
                          type="text"
                          required
                          value={coPhone}
                          onChange={(e) => setCoPhone(e.target.value)}
                          placeholder="+244948806673"
                          className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white font-mono focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] text-slate-300 block mb-1">Área de serviço *</label>
                        <select
                          value={coServiceArea}
                          onChange={(e) => setCoServiceArea(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                        >
                          <option value="Manutenção de instalações">Manutenção de instalações</option>
                          <option value="Fornecimento de materiais">Fornecimento de materiais</option>
                          <option value="Construção civil e obras">Construção civil e obras</option>
                          <option value="Sourcing industrial e logística">Sourcing industrial e logística</option>
                          <option value="Climatização e AVAC">Climatização e AVAC</option>
                          <option value="Equipamentos e EPI">Equipamentos e EPI</option>
                          <option value="Outro serviço">Outro serviço</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-300 block mb-1">Local da obra / entrega *</label>
                        <input
                          type="text"
                          required
                          value={coLocation}
                          onChange={(e) => setCoLocation(e.target.value)}
                          placeholder="Luanda"
                          className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] text-slate-300 block mb-1">Prazo pretendido</label>
                      <input
                        type="text"
                        value={coNeededBy}
                        onChange={(e) => setCoNeededBy(e.target.value)}
                        placeholder="Ex.: Urgente (48h), Esta semana, 15 dias"
                        className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-slate-300 block mb-1">Descrição do pedido *</label>
                      <textarea
                        rows={3}
                        required
                        value={coDescription}
                        onChange={(e) => setCoDescription(e.target.value)}
                        placeholder="Descreva o serviço pretendido ou produto, quantidade, unidade e especificação técnica..."
                        className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>

                    <label className="flex items-start space-x-2 text-[11px] text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={coConsent}
                        onChange={(e) => setCoConsent(e.target.checked)}
                        className="mt-0.5 rounded border-slate-700 bg-slate-950 text-cyan-500"
                      />
                      <span>
                        Autorizo a HMATIAS a registar este pedido e a contactar-me nos termos da Política de Privacidade. *
                      </span>
                    </label>

                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center justify-center space-x-1.5 transition"
                    >
                      <span>Preparar pedido</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      A referência só é apresentada após confirmação do registo. O registo não constitui cotação, confirmação de disponibilidade ou aceitação de encomenda.
                    </p>
                  </form>
                )}
              </div>
            ) : (
              <>
                <p className="text-xs text-slate-400">
                  Endpoint <code className="text-cyan-300 font-mono">POST /api/forms/submit</code> para contactos gerais, adesão de fornecedores e consultas de catálogo.
                </p>

                {formFeedback && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-800 text-xs text-emerald-300">
                    {formFeedback}
                  </div>
                )}

                <form onSubmit={handleSubmitWebsiteForm} className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">Tipo de Formulário</label>
                      <select
                        value={formTypeInput}
                        onChange={(e) => setFormTypeInput(e.target.value as any)}
                        className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white"
                      >
                        <option value="quote">Pedido de Orçamento</option>
                        <option value="contact">Contacto Geral</option>
                        <option value="supplier_onboarding">Adesão de Fornecedor</option>
                        <option value="catalog_inquiry">Consulta de Catálogo</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">Localidade / Província</label>
                      <input
                        type="text"
                        value={formLocation}
                        onChange={(e) => setFormLocation(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">Nome *</label>
                      <input
                        type="text"
                        required
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">Empresa</label>
                      <input
                        type="text"
                        value={formCompany}
                        onChange={(e) => setFormCompany(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">Email</label>
                      <input
                        type="email"
                        value={formEmail}
                        onChange={(e) => setFormEmail(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">Telefone / WhatsApp</label>
                      <input
                        type="text"
                        value={formPhone}
                        onChange={(e) => setFormPhone(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Assunto</label>
                    <input
                      type="text"
                      value={formSubject}
                      onChange={(e) => setFormSubject(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Mensagem / Detalhes *</label>
                    <textarea
                      rows={3}
                      required
                      value={formMessage}
                      onChange={(e) => setFormMessage(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-white"
                    />
                  </div>

                  <label className="flex items-center space-x-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formAutoRfq}
                      onChange={(e) => setFormAutoRfq(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 text-cyan-500"
                    />
                    <span>Converter automaticamente em RFQ rastreável ao submeter</span>
                  </label>

                  <button
                    type="submit"
                    disabled={submittingForm}
                    className="w-full py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center space-x-1.5 transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{submittingForm ? 'Enviando...' : 'Submeter Formulário'}</span>
                  </button>
                </form>
              </>
            )}
          </div>

          {/* Website Forms Inbox */}
          <div className="lg:col-span-7 bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-white text-sm">Caixa de Entrada de Formulários ({formsList.length})</h3>
                <p className="text-xs text-slate-400">Registos persistidos provenientes do site comercial.</p>
              </div>
              <div className="flex items-center space-x-2">
                <select
                  value={formFilterType}
                  onChange={(e) => {
                    setFormFilterType(e.target.value);
                    loadForms(e.target.value);
                  }}
                  className="bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-xs text-white"
                >
                  <option value="ALL">Todos os Tipos</option>
                  <option value="quote">Orçamento</option>
                  <option value="contact">Contacto</option>
                  <option value="supplier_onboarding">Fornecedor</option>
                  <option value="catalog_inquiry">Catálogo</option>
                </select>
                <a
                  href={`/api/forms/submissions/export${formFilterType !== 'ALL' ? `?formType=${encodeURIComponent(formFilterType)}` : ''}`}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium flex items-center space-x-1"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Exportar CSV</span>
                </a>
                <button
                  onClick={() => loadForms()}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                  title="Atualizar"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Forms Search Bar */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={formsSearch}
                onChange={(e) => setFormsSearch(e.target.value)}
                placeholder={lang === 'en' ? 'Search reference, company, email, phone or message...' : 'Pesquisar referência, empresa, email, telefone ou mensagem...'}
                className="w-full bg-slate-950 border border-slate-700 pl-8 pr-3 py-1.5 rounded-lg text-xs text-white placeholder-slate-500"
              />
            </div>

            {(() => {
              const q = formsSearch.trim().toLowerCase();
              const filteredForms = formsList.filter((f) => {
                if (!q) return true;
                return (
                  f.reference.toLowerCase().includes(q) ||
                  (f.name || '').toLowerCase().includes(q) ||
                  (f.company || '').toLowerCase().includes(q) ||
                  (f.email || '').toLowerCase().includes(q) ||
                  (f.phone || '').toLowerCase().includes(q) ||
                  (f.subject || '').toLowerCase().includes(q) ||
                  (f.message || '').toLowerCase().includes(q)
                );
              });
              if (filteredForms.length === 0) {
                return (
                  <div className="py-16 text-center text-xs text-slate-500">
                    {lang === 'en' ? 'No forms match the selected filter.' : 'Nenhum formulário encontrado para o filtro selecionado.'}
                  </div>
                );
              }
              return (
                <div className="space-y-2.5 max-h-[540px] overflow-y-auto">
                  {filteredForms.map((f) => (
                    <div key={f.id} className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          <span className="font-mono font-bold text-amber-400 tabular-nums">{f.reference}</span>
                          <span className="text-slate-600">·</span>
                          <span className="uppercase font-mono text-[10px] text-cyan-300">{f.formType}</span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-400 text-[11px]">{f.sourcePage}</span>
                        </div>
                        <select
                          value={f.status}
                          onChange={(e) => handleUpdateFormStatus(f.id, e.target.value as FormSubmission['status'])}
                          className="bg-slate-900 border border-slate-700 px-2 py-0.5 rounded text-[11px] text-slate-200"
                        >
                          <option value="new">Novo</option>
                          <option value="reviewed">Analisado</option>
                          <option value="converted_to_rfq">Convertido RFQ</option>
                          <option value="archived">Arquivado</option>
                        </select>
                      </div>

                      <div>
                        <div className="font-semibold text-white">
                          {f.subject || 'Submissão comercial'} — {f.name} {f.company ? `(${f.company})` : ''}
                        </div>
                        <p className="text-slate-300 text-[11px] mt-1">{f.message}</p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
                        <div className="font-mono">
                          {f.phone || '—'} · {f.email || '—'} · {f.location}
                        </div>
                        {f.linkedRfqReference ? (
                          <button
                            onClick={() => setSubTab('rfq_manager')}
                            className="text-emerald-400 hover:underline font-mono font-semibold flex items-center space-x-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Ligado a {f.linkedRfqReference}</span>
                          </button>
                        ) : (
                          <button
                            disabled={convertingFormId === f.id}
                            onClick={() => handleConvertFormToRfq(f.id)}
                            className="px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-semibold transition"
                          >
                            {convertingFormId === f.id ? 'Convertendo...' : 'Converter em RFQ'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* 5. RADAR DE OPORTUNIDADES */}
      {subTab === 'opportunities' && (
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-white text-sm">Radar de Oportunidades &amp; Concursos em Angola (<code className="text-cyan-300 font-mono text-xs">/api/opportunities</code>)</h3>
              <p className="text-xs text-slate-400">
                Alinhado com a página <code className="text-slate-300">opportunity-radar.html</code> do Source AO.
              </p>
            </div>
            <button onClick={loadOpportunities} className="text-cyan-400 hover:underline text-xs flex items-center space-x-1">
              <RefreshCw className="w-3 h-3" />
              <span>Atualizar</span>
            </button>
          </div>

          <div className="space-y-3">
            {opportunities.map((opp) => (
              <div key={opp.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 transition space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h4 className="font-bold text-white text-xs">{opp.title_pt || opp.title}</h4>
                  <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                    Ref: {opp.reference}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">{opp.scope_summary_pt || opp.scope_summary}</p>
                <div className="text-[11px] text-indigo-300">
                  <strong>Adequação Comercial:</strong> {opp.source_fit_pt || opp.source_fit}
                </div>
                <div className="flex flex-wrap items-center justify-between pt-2 border-t border-slate-800/80 text-[11px] text-slate-500 gap-2">
                  <span>Entidade: {opp.issuer} ({opp.location})</span>
                  <span className="tabular-nums">Prazo: {opp.deadline ? new Date(opp.deadline).toLocaleDateString('pt-PT') : 'A confirmar'}</span>
                  {opp.source_url && (
                    <a href={opp.source_url} target="_blank" rel="noreferrer" className="text-cyan-400 hover:underline flex items-center space-x-1">
                      <span>Ver Fonte Oficial</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. GITHUB PUBLIC PR #327 INSPECTOR & DEVELOPMENT RUNTIME BRIDGE */}
      {subTab === 'runtime' && (
        <div className="space-y-5">
          {/* GitHub PR #327 Connector */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-white text-sm flex items-center space-x-2">
                  <GitPullRequest className="w-4 h-4 text-amber-400" />
                  <span>Inspetor Público GitHub PR #327 (Source AO / RFQ / Formulários)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ligue o repositório público do GitHub ao ambiente de desenvolvimento para analisar os ficheiros do PR #327 e detetar incompatibilidades com a API.
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                inspectPr();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="owner/repositorio ou https://github.com/owner/repo/pull/327"
                className="flex-1 bg-slate-950 border border-slate-700 px-3 py-2 rounded-lg text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
              />
              <div className="flex items-center space-x-2">
                <span className="text-xs text-slate-400 font-mono">PR #</span>
                <input
                  type="number"
                  value={prNumberInput}
                  onChange={(e) => setPrNumberInput(e.target.value)}
                  className="w-20 bg-slate-950 border border-slate-700 px-2.5 py-2 rounded-lg text-xs text-white font-mono tabular-nums"
                />
                <button
                  type="submit"
                  disabled={loadingPr}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center space-x-1.5 transition"
                >
                  <GitPullRequest className="w-3.5 h-3.5" />
                  <span>{loadingPr ? 'Lendo GitHub...' : 'Inspecionar PR'}</span>
                </button>
              </div>
            </form>

            {prError && (
              <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800 text-xs text-rose-300 flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{prError}</span>
              </div>
            )}

            {prInspection?.pr && (
              <div className="space-y-4 pt-2 border-t border-slate-800">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-amber-400">#{prInspection.pr.number}</span>
                      <span className="font-semibold text-white text-sm">{prInspection.pr.title}</span>
                      <span className={`font-mono uppercase text-[10px] font-bold ${prInspection.pr.merged ? 'text-indigo-400' : prInspection.pr.state === 'open' ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {prInspection.pr.merged ? 'merged' : prInspection.pr.state}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono mt-1">
                      {prInspection.pr.head?.ref} → {prInspection.pr.base?.ref} · Autor: {prInspection.pr.user} ·{' '}
                      <span className="tabular-nums">{prInspection.files?.length || 0} ficheiros</span>{' '}
                      <span className="text-emerald-400 tabular-nums">+{prInspection.pr.additions}</span>{' '}
                      <span className="text-rose-400 tabular-nums">-{prInspection.pr.deletions}</span>
                    </div>
                  </div>
                  <a
                    href={prInspection.pr.html_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-400 hover:underline text-xs flex items-center space-x-1 shrink-0"
                  >
                    <span>Abrir no GitHub</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {/* Automated Compatibility Diagnostics */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {prInspection.diagnostics?.map((d: any) => (
                    <div key={d.id} className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs flex items-start space-x-2.5">
                      {d.status === 'ok' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
                      {d.status === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
                      {d.status === 'info' && <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />}
                      <div>
                        <div className="font-semibold text-white">{d.label}</div>
                        <p className="text-[11px] text-slate-400 mt-0.5">{d.message}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* PR Files & Diff Viewer */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-5 space-y-1.5 max-h-80 overflow-y-auto">
                    {prInspection.files?.map((f: any) => (
                      <button
                        key={f.filename}
                        type="button"
                        onClick={() => {
                          setSelectedPrFile(f);
                          setRawFilePreview(null);
                        }}
                        className={`w-full text-left p-2.5 rounded-lg border text-xs transition ${
                          selectedPrFile?.filename === f.filename
                            ? 'bg-cyan-950/50 border-cyan-500 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="font-mono text-[11px] truncate">{f.filename}</div>
                        <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1 font-mono">
                          <span>{f.area.replace(/_/g, ' ')}</span>
                          <span className="tabular-nums">
                            <span className="text-emerald-400">+{f.additions}</span>{' '}
                            <span className="text-rose-400">-{f.deletions}</span>
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="lg:col-span-7 bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-2">
                    {selectedPrFile ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2 text-xs">
                          <span className="font-mono text-cyan-300 truncate">{selectedPrFile.filename}</span>
                          <button
                            type="button"
                            onClick={() => handleLoadRawFile(selectedPrFile.filename)}
                            disabled={loadingRawFile}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium"
                          >
                            {loadingRawFile ? 'Carregando...' : 'Ver Ficheiro Completo & Validar Endpoints'}
                          </button>
                        </div>

                        {rawFilePreview && rawFilePreview.ok && (
                          <div className="p-2 rounded bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300 flex flex-wrap gap-3">
                            <span>SOURCE_AO_RUNTIME: <strong className={rawFilePreview.checks.usesRuntimeConfig ? 'text-emerald-400' : 'text-amber-400'}>{String(rawFilePreview.checks.usesRuntimeConfig)}</strong></span>
                            <span>workers.dev: <strong className={rawFilePreview.checks.usesWorkersDev ? 'text-rose-400' : 'text-emerald-400'}>{String(rawFilePreview.checks.usesWorkersDev)}</strong></span>
                            <span>/api/search: <strong className="text-cyan-300">{String(rawFilePreview.checks.callsSearch)}</strong></span>
                            <span>/api/sourcing-requests: <strong className="text-cyan-300">{String(rawFilePreview.checks.callsRfq)}</strong></span>
                            <span>/api/forms/submit: <strong className="text-cyan-300">{String(rawFilePreview.checks.callsForms)}</strong></span>
                          </div>
                        )}

                        <pre className="text-[11px] font-mono text-slate-300 overflow-auto max-h-64 whitespace-pre-wrap">
                          {rawFilePreview?.content || selectedPrFile.patch || '// Sem diff textual disponível para este ficheiro.'}
                        </pre>
                      </>
                    ) : (
                      <div className="py-12 text-center text-xs text-slate-500">
                        Selecione um ficheiro alterado no PR para inspecionar o diff ou validar chamadas da API.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Development runtime-config.js & Website Form Bridge */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-white text-sm">Configuração de Desenvolvimento (`runtime-config.js`)</h3>
                <p className="text-xs text-slate-400">
                  Substitua <code className="text-cyan-300">source-ao/runtime-config.js</code> na branch do PR #327 para apontar pesquisa, RFQ e formulários para o ambiente de desenvolvimento:
                </p>
              </div>
              <div className="flex items-center space-x-2">
                <select
                  value={runtimeTargetMode}
                  onChange={(e) => setRuntimeTargetMode(e.target.value as any)}
                  className="bg-slate-950 border border-slate-700 px-2.5 py-1.5 rounded-lg text-xs text-white"
                >
                  <option value="dev_cloud">URL Desenvolvimento (ais-dev)</option>
                  <option value="current_origin">Origem Atual ({window.location.host})</option>
                </select>
                <button
                  onClick={() => copyToClipboard(runtimeSnippet, 'runtimeSnippet')}
                  className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center space-x-1.5 transition"
                >
                  {copiedKey === 'runtimeSnippet' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'runtimeSnippet' ? 'Copiado!' : 'Copiar runtime-config.js'}</span>
                </button>
              </div>
            </div>

            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 font-mono text-xs text-cyan-300 overflow-x-auto select-all">
              <pre>{runtimeSnippet}</pre>
            </div>

            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center space-x-1.5">
                  <Code2 className="w-4 h-4 text-amber-400" />
                  <span>Adaptador para Formulários HTML do Website (<code className="text-cyan-300 font-mono">/api/forms/submit</code>)</span>
                </span>
                <button
                  onClick={() => copyToClipboard(formsBridgeSnippet, 'formsBridgeSnippet')}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center space-x-1"
                >
                  {copiedKey === 'formsBridgeSnippet' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'formsBridgeSnippet' ? 'Copiado!' : 'Copiar Adaptador'}</span>
                </button>
              </div>
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 font-mono text-xs text-slate-300 overflow-x-auto">
                <pre>{formsBridgeSnippet}</pre>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-300 flex items-center space-x-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  <span>Patch Específico para <code className="font-mono">matias500mhf-star/hmatias-website</code> (PR #327)</span>
                </span>
                <button
                  onClick={() => copyToClipboard(pr327WebsitePatch, 'pr327WebsitePatch')}
                  className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center space-x-1"
                >
                  {copiedKey === 'pr327WebsitePatch' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'pr327WebsitePatch' ? 'Copiado!' : 'Copiar Patch PR #327'}</span>
                </button>
              </div>
              <div className="bg-slate-950 p-4 rounded-xl border border-amber-500/25 font-mono text-xs text-amber-100/90 overflow-x-auto">
                <pre>{pr327WebsitePatch}</pre>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-950 border border-cyan-900/60 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-cyan-300">
                  {lang === 'en'
                    ? 'Direct smart-rfq.js Bridge (PR #327 Drop-in)'
                    : 'Integração Direta smart-rfq.js (Drop-in PR #327)'}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      `<script src="${window.location.origin}/source-ao/smart-rfq.js" defer></script>`,
                      'smartRfqScriptTag'
                    )
                  }
                  className="px-2.5 py-1 rounded bg-cyan-900/50 hover:bg-cyan-800/60 border border-cyan-700 text-cyan-200 text-[11px] font-semibold flex items-center gap-1"
                >
                  {copiedKey === 'smartRfqScriptTag' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === 'smartRfqScriptTag' ? 'Copiado!' : 'Copiar Tag <script>'}</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                {lang === 'en'
                  ? 'Replaces the browser-only smart-rfq.js stub: posts #smart-rfq-form directly to POST /api/sourcing-requests and returns reference + tracking URL + WhatsApp handoff.'
                  : 'Substitui o smart-rfq.js local do PR #327: envia #smart-rfq-form diretamente para POST /api/sourcing-requests e devolve referência + link direto de rastreio + WhatsApp.'}
              </p>
              <div className="bg-slate-900 border border-slate-800 rounded p-2.5 font-mono text-[11px] text-cyan-300 break-all select-all">
                {`<script src="${window.location.origin}/source-ao/smart-rfq.js" defer></script>`}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. PARCEIROS & ORDENS DE COMPRA (PO) */}
      {subTab === 'partners_po' && (
        <PartnersAndPoPanel
          lang={lang}
          copyToClipboard={copyToClipboard}
          copiedKey={copiedKey}
        />
      )}
    </div>
  );
}
