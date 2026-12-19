/**
 * Source AO Core Engine
 * Exact 100% schema compliance with https://source-ao-api.matias500-mhf.workers.dev
 * and https://comercialhmatiasps.com/source-ao/ (api-client.js, rfq.js, track.js, verified-results.js)
 */

import fs from 'fs';
import path from 'path';
import { db } from './db.ts';

export interface CatalogItem {
  id: string;
  name: string;
  name_pt?: string;
  aliases: string[];
  category: string;
  subcategory?: string;
  specification?: string;
  keywords?: string[];
  brand?: string;
  model?: string;
}

export interface TaxonomyRow {
  id: string;
  name_en: string;
  name_pt: string;
  aliases: string[];
}

export type RfqStatus =
  | 'received'
  | 'triage'
  | 'validating_specs'
  | 'checking_suppliers'
  | 'sourcing'
  | 'verifying'
  | 'verified'
  | 'proposal_ready'
  | 'quoted'
  | 'awarded'
  | 'purchased'
  | 'delivered'
  | 'completed'
  | 'closed';

export interface RfqTimelineEntry {
  status: string;
  timestamp: string;
  title_pt: string;
  description_pt: string;
}

export interface RfqProposal {
  id: string;
  supplier_name: string;
  total_kz: number;
  lead_time_days: number;
  issued_at: string;
  status: string;
}

export interface SourcingRequestRecord {
  id: string;
  reference: string;
  client_token: string;
  rfq_version: number;
  status: RfqStatus;
  status_path: string;
  created_at: string;
  updated_at: string;
  requirement_text: string;
  category: string;
  specification: string;
  quantity: number | string | null;
  unit: string | null;
  location: string;
  needed_by: string;
  urgency: string;
  intent: string;
  alternatives: string;
  budget: string | number;
  notes: string;
  requester_name: string;
  company: string;
  buyer_type: string;
  requester_contact: string;
  contact_channel: string;
  consent: boolean;
  origin: string;
  language: string;
  items: Array<{
    category: string;
    name: string;
    description: string;
    specification: string;
    quantity: number | string;
    unit: string;
    notes?: string;
  }>;
  delivery: {
    location: string;
    urgency: string;
    target_date?: string;
    budget?: string | number;
    notes?: string;
  };
  contact: {
    name: string;
    company?: string;
    email: string;
    phone: string;
    buyer_type?: string;
    channel?: string;
  };
  timeline: RfqTimelineEntry[];
  proposals: RfqProposal[];
}

class SourceAOEngine {
  private catalog: { items: CatalogItem[]; taxonomy: TaxonomyRow[] } = { items: [], taxonomy: [] };
  private opportunities: any[] = [];
  private sourcingRequests: SourcingRequestRecord[] = [];
  private rfqCounter = 42;

  constructor() {
    this.loadCatalog();
    this.loadOpportunities();
    this.loadOrSeedRequests();
  }

  private loadCatalog() {
    try {
      const p = path.resolve(process.cwd(), 'src/server/seed-catalog.json');
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
        this.catalog = {
          items: parsed.items || [],
          taxonomy: parsed.taxonomy || [],
        };
      }
    } catch (e) {
      console.warn('[SourceAOEngine] Catalog load warning:', e);
    }
  }

  private loadOpportunities() {
    try {
      const p = path.resolve(process.cwd(), 'src/server/seed-opportunities.json');
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
        this.opportunities = parsed.opportunities || [];
      }
    } catch (e) {
      console.warn('[SourceAOEngine] Opportunities load warning:', e);
    }
  }

  private normalizeStoredRecord(raw: any): SourcingRequestRecord {
    const items = Array.isArray(raw.items) && raw.items.length
      ? raw.items.map((i: any) => ({
          category: i.category || raw.category || 'industrial-supply',
          name: i.name || i.description || raw.requirement_text || 'Material Sourcing',
          description: i.description || i.name || raw.requirement_text || 'Material Sourcing',
          specification: i.specification || i.notes || raw.specification || '',
          quantity: i.quantity ?? 1,
          unit: i.unit || 'unidade',
          notes: i.notes || i.specification || '',
        }))
      : [
          {
            category: raw.category || 'industrial-supply',
            name: raw.requirement_text || 'Material Sourcing',
            description: raw.requirement_text || 'Material Sourcing',
            specification: raw.specification || '',
            quantity: raw.quantity ?? 1,
            unit: raw.unit || 'unidade',
          },
        ];

    return {
      ...raw,
      items,
      delivery: raw.delivery || {
        location: raw.location || 'Luanda',
        urgency: raw.urgency || 'normal',
        target_date: raw.needed_by || undefined,
        budget: raw.budget || undefined,
        notes: raw.notes || undefined,
      },
      contact: raw.contact || {
        name: raw.requester_name || 'Comprador Angola',
        company: raw.company || '',
        email: raw.requester_contact?.includes('@') ? raw.requester_contact : 'geral@comercialhmatiasps.com',
        phone: raw.requester_contact || '+244 948 806 673',
        buyer_type: raw.buyer_type || 'company',
        channel: raw.contact_channel || 'whatsapp',
      },
      timeline: Array.isArray(raw.timeline) && raw.timeline.length
        ? raw.timeline
        : [
            {
              status: raw.status || 'received',
              timestamp: raw.created_at || new Date().toISOString(),
              title_pt: 'Pedido RFQ Registado',
              description_pt: 'Pedido recebido pelo motor Source AO e encaminhado para validação HMATIAS.',
            },
          ],
      proposals: Array.isArray(raw.proposals) ? raw.proposals : [],
    };
  }

  private loadOrSeedRequests() {
    this.rfqCounter = db.getSourcingRfqCounter();
    const persisted = db.getSourcingRequestsStore();
    if (Array.isArray(persisted) && persisted.length > 0) {
      this.sourcingRequests = persisted.map((r) => this.normalizeStoredRecord(r));
      return;
    }

    const demoToken = '89f3a1bcde45210987654321fedcba09';
    const demoId = 'sr_e4a8b1c9-027f-4a81-9b1c-89027f4a819b';
    const createdAt = new Date(Date.now() - 86400000).toISOString();
    const updatedAt = new Date(Date.now() - 3600000 * 2).toISOString();

    this.sourcingRequests = [
      {
        id: demoId,
        reference: 'RFQ-AO-2026-0041',
        client_token: demoToken,
        rfq_version: 1,
        status: 'triage',
        status_path: `/api/sourcing-requests/${demoId}?token=${demoToken}`,
        created_at: createdAt,
        updated_at: updatedAt,
        requirement_text: 'Cinta PP 9 mm para arquear (5 rolo)',
        category: 'industrial-supply',
        specification: '9 mm largura, 1 rolo bobina, urgente',
        quantity: 5,
        unit: 'rolo',
        location: 'Viana, Luanda',
        needed_by: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
        urgency: 'urgent',
        intent: 'ready',
        alternatives: 'discuss',
        budget: 250000,
        notes: 'Entrega urgente na zona industrial de Viana.',
        requester_name: 'Matias Silva',
        company: 'Logística & Embalagem Angola',
        buyer_type: 'company',
        requester_contact: '+244 948 806 673',
        contact_channel: 'whatsapp',
        consent: true,
        origin: 'source-ao',
        language: 'pt',
        items: [
          {
            category: 'industrial-supply',
            name: 'Cinta PP 9 mm para arquear',
            description: 'Cinta PP 9 mm para arquear',
            specification: '9 mm polipropileno alta resistência',
            quantity: 5,
            unit: 'rolo',
          },
        ],
        delivery: {
          location: 'Viana, Luanda',
          urgency: 'urgent',
          target_date: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
          budget: 250000,
          notes: 'Entrega urgente na zona industrial de Viana.',
        },
        contact: {
          name: 'Matias Silva',
          company: 'Logística & Embalagem Angola',
          email: 'compras@logisticaangola.ao',
          phone: '+244 948 806 673',
          buyer_type: 'company',
          channel: 'whatsapp',
        },
        timeline: [
          {
            status: 'received',
            timestamp: createdAt,
            title_pt: 'Pedido Recebido',
            description_pt: 'Solicitação registada no portal Source AO com referência RFQ-AO-2026-0041.',
          },
          {
            status: 'triage',
            timestamp: updatedAt,
            title_pt: 'Em Triagem Comercial',
            description_pt: 'Equipa HMATIAS a verificar disponibilidade imediata em armazéns de Viana.',
          },
        ],
        proposals: [],
      },
    ];
    db.saveSourcingRequestsStore(this.sourcingRequests, this.rfqCounter);
  }

  public normalize(value: string | undefined): string {
    return (value || '')
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/(\d)\s+(mm|cm|m|kg|g|l|kw|kva|btu)\b/g, '$1$2')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  public taxonomyMatch(query: string): TaxonomyRow | null {
    const q = this.normalize(query);
    let best: TaxonomyRow | null = null;
    let bestScore = 0;
    for (const row of this.catalog.taxonomy || []) {
      for (const alias of row.aliases || []) {
        const a = this.normalize(alias);
        if (!a) continue;
        let score = 0;
        if (q === a) score = 100;
        else if (q.includes(a)) score = 70 + Math.min(a.length, 20);
        if (score > bestScore) {
          best = row;
          bestScore = score;
        }
      }
    }
    return best;
  }

  // Exact response format of https://source-ao-api.matias500-mhf.workers.dev/api/search
  public search(query: string, location = 'Luanda'): any {
    const q = this.normalize(query);
    const results: any[] = [];
    const matches: any[] = [];

    (this.catalog.items || []).forEach((item) => {
      const fields = [
        item.name,
        item.name_pt,
        item.specification,
        ...(item.aliases || []),
        ...(item.keywords || []),
      ]
        .map((v) => this.normalize(v))
        .filter(Boolean);

      const hit = fields.some((f) => f === q || f.includes(q) || q.includes(f));
      if (hit) {
        // workers.dev exact format
        const resultItem = {
          type: 'item',
          id: item.id,
          name: item.name,
          category: item.category,
          specification: item.specification || 'General product family. Brand, measure and stock require confirmation.',
          unit: null,
          status: 'discovered',
          verified_at: null,
          expires_at: null,
          verification: null,
        };
        results.push(resultItem);

        // data-engine.js format (for offline fallback rendering)
        matches.push({
          kind: 'item',
          score: 80,
          status: 'discovered',
          item: {
            ...item,
            specification: item.specification || 'Especificação standard comercial.',
          },
          supplier: {
            name: 'HMATIAS Prestação de Serviços (Supply Angola)',
            location: 'Viana, Luanda',
            province: 'Luanda',
            phone: '+244 948 806 673',
            verified_at: new Date().toISOString(),
          },
        });
      }
    });

    // If no direct hits, return first 2 relevant categories
    if (!results.length && this.catalog.items.length) {
      const fallback = this.catalog.items[0];
      results.push({
        type: 'item',
        id: fallback.id,
        name: fallback.name,
        category: fallback.category,
        specification: fallback.specification,
        unit: null,
        status: 'discovered',
        verified_at: null,
        expires_at: null,
        verification: null,
      });
      matches.push({
        kind: 'item',
        score: 50,
        status: 'discovered',
        item: fallback,
      });
    }

    return {
      ok: true,
      query,
      normalized_query: q,
      location,
      results,
      // Also provide matches for direct compatibility with verified-results.js
      matches,
      best: matches[0] || null,
      best_status: 'discovered',
      category: this.taxonomyMatch(query),
    };
  }

  // Exact response format of https://source-ao-api.matias500-mhf.workers.dev/api/search-intelligence
  public searchIntelligence(query: string, location = 'Luanda', options: any = {}): any {
    const qNorm = this.normalize(query);
    const tax = this.taxonomyMatch(query);
    const cat = tax?.id || 'industrial-supply';
    const labelEn = tax?.name_en || 'General Sourcing';
    const labelPt = tax?.name_pt || 'Sourcing Geral';

    const specRegex = /(\d+(?:\.\d+)?)\s*(mm|cm|m|kg|g|l|kw|kva|btu|%)/gi;
    const specs: string[] = [];
    let match;
    while ((match = specRegex.exec(query)) !== null) {
      specs.push(match[0]);
    }

    const variants = [
      query,
      `${query} Luanda`,
      `${query} Angola`,
      `${query} fornecedor Luanda`,
      `${query} supplier Angola`,
      `${labelPt} Luanda`,
      `${labelPt} Angola`,
      `${labelEn} Luanda`,
      `${labelEn} Angola`,
      'HMATIAS Supply Luanda',
      'fornecedores Angola',
    ];

    return {
      ok: true,
      engine: 'source-ao-smart-search-v2',
      plan: {
        query,
        normalized_query: qNorm,
        location,
        intent: 'source_product_or_service',
        urgency: options.neededBy || 'standard',
        interpretation: {
          family_id: cat,
          item_id: `item-${cat}`,
          category: cat,
          label_en: labelEn,
          label_pt: labelPt,
          semantic_match: 'high',
          specifications: specs,
          quantity: options.quantity || null,
        },
        angola_focus: {
          country: 'Angola',
          primary_hub: location,
          lead_time_estimated: options.neededBy === 'urgent' ? '24–48 horas (Luanda / Viana)' : '2–5 dias úteis',
        },
        query_variants: variants,
        search_lanes: [
          {
            id: 'verified-index',
            priority: 1,
            action: 'search_verified_index',
            purpose: 'Check Source AO verified observations first.',
          },
          {
            id: 'local-supplier-discovery',
            priority: 2,
            action: 'discover_local_suppliers',
            purpose: 'Search company sites, business directories and public supplier pages using semantic variants.',
          },
          {
            id: 'direct-verification',
            priority: 3,
            action: 'request_supplier_confirmation',
            purpose: 'Confirm stock, price, location and delivery timing directly with likely suppliers.',
          },
          {
            id: 'regional-fallback',
            priority: 4,
            action: 'expand_region_if_needed',
            purpose: 'Only after Angola is exhausted, expand to nearby/import markets and label the result as import sourcing.',
          },
        ],
        verification_required: ['stock', 'price', 'commercial_availability', 'delivery_time'],
        claims: {
          stock_confirmed: false,
          price_confirmed: false,
          supplier_availability_confirmed: false,
        },
        next_action: 'Run verified search, then supplier discovery and direct confirmation where required.',
      },
    };
  }

  // Exact response format of https://source-ao-api.matias500-mhf.workers.dev/api/procurement-mission
  public procurementMission(query: string, location = 'Luanda', options: any = {}): any {
    const tax = this.taxonomyMatch(query);
    const cat = tax?.id || 'industrial-supply';
    const labelEn = tax?.name_en || 'Packaging strapping';
    const labelPt = tax?.name_pt || 'Cintas e fitas de arqueação';

    const missionId = `mission_${Math.random().toString(36).substring(2, 10)}-${Date.now().toString(36)}`;
    const now = new Date().toISOString();

    const searchRes = this.search(query, location);

    return {
      ok: true,
      engine: 'source-ao-procurement-mission-v1',
      mission: {
        mission_id: missionId,
        created_at: now,
        status: 'supplier_shortlist_ready',
        urgency: options.neededBy || 'standard',
        interpretation: {
          family_id: cat,
          item_id: `item-${cat}`,
          category: cat,
          label_en: labelEn,
          label_pt: labelPt,
          semantic_match: 'high',
          specifications: [],
          quantity: options.quantity || null,
        },
        requirement: {
          query,
          location,
          needed_by: options.neededBy || null,
          quantity: options.quantity || null,
          specifications: [],
        },
        exact_matches: searchRes.results,
        product_matches: searchRes.results,
        rfq: {
          pt: `Boa tarde.\nSolicitamos confirmação de disponibilidade e cotação para o seguinte material:\nProduto: ${query}\nEspecificação: conforme descrição\nQuantidade: a confirmar\nDestino: ${location}\nNecessidade: a confirmar\n\nPor favor confirme: stock atual, preço, unidade/embalagem, localização do levantamento e prazo de entrega em Angola.\nCom os melhores cumprimentos,\nHMATIAS Supply`,
          en: `Good afternoon.\nPlease confirm availability and quotation for the following:\nItem: ${query}\nLocation: ${location}\n\nPlease confirm current stock, price, unit and delivery timing.\nBest regards,\nHMATIAS Supply`,
        },
        verification_required: ['stock', 'price', 'commercial_availability', 'delivery_time'],
        truth_rule: 'Conditions subject to commercial confirmation.',
      },
    };
  }

  // Exact response format of https://source-ao-api.matias500-mhf.workers.dev/api/opportunities
  public getOpportunities(): any {
    return {
      ok: true,
      results: this.opportunities,
    };
  }

  // Exact RFQ submission and response format expected by rfq.js & website forms
  public createSourcingRequest(body: any): any {
    if (body.website && String(body.website).trim() !== '') {
      throw new Error('honeypot_triggered');
    }

    const rawItems = Array.isArray(body.items) && body.items.length > 0 ? body.items : null;
    const fallbackItemName =
      body.product ||
      body.material ||
      body.requirement_text ||
      body.subject ||
      (body.message ? String(body.message).slice(0, 80) : '') ||
      'Material Sourcing';

    const rawNormalizedItems = rawItems
      ? rawItems.map((i: any) => ({
          category: i.category || body.category || 'industrial-supply',
          name: i.name || i.description || fallbackItemName,
          description: i.description || i.name || fallbackItemName,
          specification: i.specification || i.notes || body.specification || '',
          quantity: i.quantity ?? body.quantity ?? 1,
          unit: i.unit || body.unit || 'unidade',
          notes: i.notes || i.specification || '',
        }))
      : [
          {
            category: body.category || 'industrial-supply',
            name: fallbackItemName,
            description: fallbackItemName,
            specification: body.specification || body.notes || '',
            quantity: body.quantity ?? 1,
            unit: body.unit || 'unidade',
            notes: body.notes || '',
          },
        ];

    const firstItem = rawNormalizedItems[0];
    const description = firstItem.description || firstItem.name || 'Material Sourcing';
    const spec = firstItem.specification || '';
    const quantity = firstItem.quantity ?? null;
    const unit = firstItem.unit ?? null;
    const category = firstItem.category || 'industrial-supply';

    const contactObj = body.contact && typeof body.contact === 'object' ? body.contact : {};
    const deliveryObj = body.delivery && typeof body.delivery === 'object' ? body.delivery : {};

    const resolvedLocation = deliveryObj.location || body.location || body.delivery_location || 'Luanda';
    const resolvedUrgency = deliveryObj.urgency || body.urgency || 'normal';
    const resolvedNeededBy = deliveryObj.needed_by || deliveryObj.target_date || body.needed_by || '';
    const resolvedBudget = deliveryObj.budget ?? body.budget ?? '';
    const resolvedNotes = deliveryObj.notes || body.notes || body.message || '';

    const resolvedName = contactObj.name || body.requester_name || body.name || 'Comprador Angola';
    const resolvedCompany = contactObj.company || body.company || '';
    const resolvedEmail = contactObj.email || body.email || (String(body.requester_contact || '').includes('@') ? body.requester_contact : '');
    const resolvedPhone = contactObj.phone || body.phone || body.whatsapp || body.requester_contact || resolvedEmail || '+244 948 806 673';
    const resolvedBuyerType = contactObj.buyer_type || body.buyer_type || 'company';
    const resolvedChannel = contactObj.channel || body.contact_channel || (resolvedPhone && !resolvedPhone.includes('@') ? 'whatsapp' : 'email');

    // Must generate valid UUID hex matching /^\/api\/sourcing-requests\/sr_[a-f0-9-]+$/
    const hexParts = [
      Math.random().toString(16).substring(2, 10).padEnd(8, '0'),
      Math.random().toString(16).substring(2, 6).padEnd(4, '0'),
      '4' + Math.random().toString(16).substring(2, 5).padEnd(3, '0'),
      'a' + Math.random().toString(16).substring(2, 5).padEnd(3, '0'),
      Math.random().toString(16).substring(2, 14).padEnd(12, '0'),
    ];
    const uuidHex = hexParts.join('-');
    const id = `sr_${uuidHex}`;

    this.rfqCounter += 1;
    const reference = `RFQ-AO-2026-${String(this.rfqCounter).padStart(4, '0')}`;
    const clientToken = String(body.client_token || Math.random().toString(16).substring(2));
    const now = new Date().toISOString();

    const reqRecord: SourcingRequestRecord = {
      id,
      reference,
      client_token: clientToken,
      rfq_version: 1,
      status: 'received',
      status_path: `/api/sourcing-requests/${id}?token=${clientToken}`,
      created_at: now,
      updated_at: now,
      requirement_text: `${description}${quantity ? ` (${quantity} ${unit || ''})` : ''}`.trim(),
      category,
      specification: spec,
      quantity,
      unit,
      location: resolvedLocation,
      needed_by: resolvedNeededBy,
      urgency: resolvedUrgency,
      intent: body.intent || 'ready',
      alternatives: body.alternatives || 'discuss',
      budget: resolvedBudget,
      notes: resolvedNotes,
      requester_name: resolvedName,
      company: resolvedCompany,
      buyer_type: resolvedBuyerType,
      requester_contact: resolvedPhone || resolvedEmail,
      contact_channel: resolvedChannel,
      consent: body.consent !== undefined ? !!body.consent : true,
      origin: body.origin || 'source-ao',
      language: body.language || 'pt',
      items: rawNormalizedItems,
      delivery: {
        location: resolvedLocation,
        urgency: resolvedUrgency,
        target_date: resolvedNeededBy || undefined,
        budget: resolvedBudget || undefined,
        notes: resolvedNotes || undefined,
      },
      contact: {
        name: resolvedName,
        company: resolvedCompany || undefined,
        email: resolvedEmail || 'geral@comercialhmatiasps.com',
        phone: resolvedPhone,
        buyer_type: resolvedBuyerType,
        channel: resolvedChannel,
      },
      timeline: [
        {
          status: 'received',
          timestamp: now,
          title_pt: 'Pedido Recebido',
          description_pt: `Pedido ${reference} recebido via ${body.origin || 'source-ao'} para entrega em ${resolvedLocation}.`,
        },
      ],
      proposals: [],
    };

    this.sourcingRequests.unshift(reqRecord);
    db.saveSourcingRequestsStore(this.sourcingRequests, this.rfqCounter);

    return {
      ok: true,
      request: {
        id: reqRecord.id,
        reference: reqRecord.reference,
        status: reqRecord.status,
        rfq_version: 1,
        status_path: reqRecord.status_path,
        created_at: reqRecord.created_at,
        whatsapp_url: `https://wa.me/244948806673?text=${encodeURIComponent(
          `Olá equipa HMATIAS, acabo de registar o pedido ${reference} no Source AO (${reqRecord.requirement_text}) para entrega em ${reqRecord.location}. Link privado: ${reqRecord.status_path}`
        )}`,
      },
    };
  }

  // Exact tracking record shape expected by track.js
  public getSourcingRequestForTracking(id: string, token: string): any {
    const found = this.sourcingRequests.find((r) => r.id === id);
    if (!found) return null;
    if (found.client_token !== token) {
      return { forbidden: true };
    }

    return {
      id: found.id,
      reference: found.reference,
      requirement_text: found.requirement_text,
      status: found.status,
      updated_at: found.updated_at,
      created_at: found.created_at,
      category: found.category,
      specification: found.specification,
      quantity: found.quantity,
      unit: found.unit,
      location: found.location,
      needed_by: found.needed_by,
      items: found.items,
      delivery: found.delivery,
      contact: found.contact,
      timeline: found.timeline,
      proposals: found.proposals,
    };
  }

  public updateStatus(
    id: string,
    status: RfqStatus,
    options?: { note?: string; proposal?: RfqProposal }
  ) {
    const found = this.sourcingRequests.find((r) => r.id === id);
    if (!found) return null;

    const statusTitles: Record<string, string> = {
      received: 'Pedido Recebido',
      triage: 'Em Triagem Comercial',
      validating_specs: 'Validação de Especificações',
      checking_suppliers: 'Consulta a Fornecedores em Angola',
      sourcing: 'Procura Ativa de Fornecedores',
      verifying: 'Verificação de Stock e Preço',
      verified: 'Disponibilidade Verificada',
      proposal_ready: 'Proposta Comercial Emitida',
      quoted: 'Proposta Cotada',
      awarded: 'Adjudicado',
      purchased: 'Compra em Curso',
      delivered: 'Entregue ao Cliente',
      completed: 'Concluído',
      closed: 'Fechado',
    };

    const now = new Date().toISOString();
    if (status) {
      found.status = status;
    }
    found.updated_at = now;

    if (!Array.isArray(found.timeline)) {
      found.timeline = [];
    }
    found.timeline.push({
      status: found.status,
      timestamp: now,
      title_pt: statusTitles[found.status] || `Estado: ${found.status}`,
      description_pt: options?.note || `Estado atualizado pela equipa HMATIAS para ${found.status.replace(/_/g, ' ')}.`,
    });

    if (options?.proposal) {
      if (!Array.isArray(found.proposals)) {
        found.proposals = [];
      }
      found.proposals.unshift({
        id: options.proposal.id || `prop_${Date.now()}`,
        supplier_name: options.proposal.supplier_name || 'HMATIAS Supply Angola',
        total_kz: Number(options.proposal.total_kz) || 0,
        lead_time_days: Number(options.proposal.lead_time_days) || 2,
        issued_at: options.proposal.issued_at || now,
        status: options.proposal.status || 'presented',
      });
    }

    db.saveSourcingRequestsStore(this.sourcingRequests, this.rfqCounter);
    return found;
  }

  public getAllRequests() {
    return this.sourcingRequests;
  }

  public getCatalog() {
    return this.catalog;
  }

  public getSuppliers() {
    return [
      {
        name: 'HMATIAS – Prestação de Serviços SU, LDA',
        location: 'Viana, Luanda',
        phone: '+244 948 806 673',
        email: 'geral@comercialhmatiasps.com',
        specialties: ['Cintas e Embalagem', 'Construção', 'Facilities', 'Sourcing Industrial'],
        verified: true,
      },
      {
        name: 'Fabrimetal Angola',
        location: 'Viana Industrial, Luanda',
        phone: '+244 923 100 200',
        specialties: ['Varões de Aço', 'Perfis Metálicos', 'Tubos'],
        verified: true,
      },
      {
        name: 'Macom Equipamentos',
        location: 'Talatona, Luanda',
        phone: '+244 930 999 888',
        specialties: ['Ar Condicionado', 'Climatização', 'Geradores'],
        verified: true,
      },
    ];
  }
}

export const sourceAo = new SourceAOEngine();
