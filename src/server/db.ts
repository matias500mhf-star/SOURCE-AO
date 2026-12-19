/**
 * Source AO Core Database & Memory Store
 * Supports User Authentication, Multi-Collection Delta Sync, and Real-Time SSE clients.
 */

import fs from 'fs';
import path from 'path';

export interface User {
  id: string;
  username: string;
  email: string;
  passwordHash: string; // Stored securely
  role: 'player' | 'developer' | 'admin';
  displayName: string;
  avatarUrl?: string;
  createdAt: string;
  lastLoginAt: string;
  metadata?: Record<string, any>;
}

export interface Character {
  id: string;
  userId: string;
  name: string;
  characterClass: 'Guerrero' | 'Mago' | 'Paladín' | 'Clérigo' | 'Cazador' | 'Ladrón';
  level: number;
  experience: number;
  gold: number;
  health: { current: number; max: number };
  mana: { current: number; max: number };
  energy: { current: number; max: number };
  position: { map: string; x: number; y: number };
  inventory: Array<{ id: string; name: string; quantity: number; equipped: boolean; icon?: string }>;
  updatedAt: string;
  revision: number;
}

export interface SyncRecord {
  id: string;
  collection: string;
  userId: string;
  data: any;
  revision: number;
  updatedAt: string;
  isDeleted?: boolean;
}

export interface SyncHistoryEntry {
  id: string;
  revision: number;
  timestamp: string;
  collection: string;
  action: string;
  userId: string;
  itemsCount: number;
  conflictResolution: string;
  status: 'SUCCESS' | 'CONFLICT_RESOLVED' | 'OPTIMAL';
  details: string;
}

export interface ApiKey {
  id: string;
  key: string;
  name: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  userId?: string;
  ip: string;
  details: string;
}

export interface GameState {
  serverStatus: 'ONLINE' | 'MAINTENANCE' | 'OFFLINE';
  serverName: string;
  gameVersion: string;
  activePlayersCount: number;
  xpMultiplier: number;
  dropMultiplier: number;
  worldEvent: string;
  lastWorldEventTime: string;
  dayNightCycle: 'DAY' | 'DUSK' | 'NIGHT' | 'DAWN';
}

export interface FormSubmission {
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
  fields: Record<string, any>;
  status: 'new' | 'reviewed' | 'converted_to_rfq' | 'archived';
  linkedRfqId?: string;
  linkedRfqReference?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerApplication {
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
  portfolioUrl?: string;
  note?: string;
  capabilities: string[];
  sectors: string[];
  status: 'received' | 'under_review' | 'approved' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

export interface ThreeWayMatchDetails {
  po_amount_kz?: number;
  delivery_note_ref?: string;
  delivery_note_date?: string;
  delivery_qty_ok?: boolean;
  invoice_ref?: string;
  invoice_date?: string;
  invoice_amount_kz?: number;
  variance_kz?: number;
  alerts?: string[];
  audit_note?: string;
  verified_by?: string;
  verified_at?: string;
}

export function evaluateThreeWayMatch(
  poTotalKz: number | undefined,
  details: ThreeWayMatchDetails = {}
): {
  status: 'PENDENTE' | 'DIVERGENCIA' | 'APROVADO';
  details: ThreeWayMatchDetails;
} {
  const poAmount = details.po_amount_kz !== undefined ? Number(details.po_amount_kz) : poTotalKz;
  const invAmount =
    details.invoice_amount_kz !== undefined && String(details.invoice_amount_kz) !== ''
      ? Number(details.invoice_amount_kz)
      : undefined;
  const grRef = details.delivery_note_ref ? String(details.delivery_note_ref).trim() : '';
  const invRef = details.invoice_ref ? String(details.invoice_ref).trim() : '';
  const alerts: string[] = [];

  if (!grRef) alerts.push('Guia de Entrega (GR) em falta.');
  if (!invRef) alerts.push('Fatura do fornecedor em falta.');
  if (details.delivery_qty_ok === false) {
    alerts.push('Divergência assinalada nas quantidades recebidas.');
  }

  let varianceKz: number | undefined;
  if (poAmount !== undefined && invAmount !== undefined && Number.isFinite(poAmount) && Number.isFinite(invAmount)) {
    varianceKz = Math.round((invAmount - poAmount) * 100) / 100;
    if (Math.abs(varianceKz) > 0.01) {
      const sign = varianceKz > 0 ? '+' : '';
      alerts.push(`Divergência de valor PO vs Fatura: ${sign}${varianceKz.toLocaleString('pt-PT')} Kz.`);
    }
  }

  let status: 'PENDENTE' | 'DIVERGENCIA' | 'APROVADO' = 'PENDENTE';
  if (details.delivery_qty_ok === false || (varianceKz !== undefined && Math.abs(varianceKz) > 0.01)) {
    status = 'DIVERGENCIA';
  } else if (grRef && invRef && details.delivery_qty_ok === true && invAmount !== undefined) {
    status = 'APROVADO';
  }

  return {
    status,
    details: {
      ...details,
      ...(poAmount !== undefined && Number.isFinite(poAmount) ? { po_amount_kz: poAmount } : {}),
      ...(grRef ? { delivery_note_ref: grRef } : { delivery_note_ref: undefined }),
      ...(invRef ? { invoice_ref: invRef } : { invoice_ref: undefined }),
      ...(invAmount !== undefined && Number.isFinite(invAmount) ? { invoice_amount_kz: invAmount } : {}),
      variance_kz: varianceKz,
      alerts,
    },
  };
}

export interface PurchaseOrder {
  id: string;
  po_code: string;
  client_token: string;
  rfq_reference?: string;
  supplier_name: string;
  location: string;
  tracking_status: 'PO_EMITIDA' | 'CONFIRMADA' | 'EM_PREPARACAO' | 'EM_TRANSITO' | 'DESEMBARACO' | 'ENTREGUE' | 'CANCELADA';
  three_way_match_status: 'PENDENTE' | 'DIVERGENCIA' | 'APROVADO';
  three_way_match?: ThreeWayMatchDetails;
  estimated_delivery: string;
  total_kz?: number;
  items: Array<{ name: string; quantity: number | string; unit?: string }>;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface DatabaseSchema {
  users: User[];
  characters: Character[];
  syncRecords: SyncRecord[];
  syncHistory?: SyncHistoryEntry[];
  sourcingRequests?: any[];
  sourcingRfqCounter?: number;
  formSubmissions?: FormSubmission[];
  partnerApplications?: PartnerApplication[];
  purchaseOrders?: PurchaseOrder[];
  githubConfig?: {
    repo: string;
    prNumber: number;
    lastCheckedAt?: string;
  };
  apiKeys: ApiKey[];
  gameState: GameState;
  auditLogs: AuditLog[];
  allowedOrigins: string[];
  currentRevision: number;
}

const DB_FILE_PATH = path.resolve(process.cwd(), 'data_source_ao.json');

// Default initial state
const getInitialSeed = (): DatabaseSchema => ({
  currentRevision: 104,
  allowedOrigins: [
    'https://comercialhmatiasps.com',
    'http://comercialhmatiasps.com',
    'https://www.comercialhmatiasps.com',
    'http://localhost:3000',
    'http://localhost:5173',
  ],
  sourcingRfqCounter: 42,
  sourcingRequests: [],
  githubConfig: {
    repo: 'matias500mhf-star/hmatias-website',
    prNumber: 327,
  },
  partnerApplications: [],
  purchaseOrders: [
    {
      id: 'po_ao_2026_0001',
      po_code: 'PO-AO-2026-0001',
      client_token: '',
      rfq_reference: 'RFQ-AO-2026-0042',
      supplier_name: 'HMATIAS Supply & Parceiros Angola',
      location: 'Viana, Luanda',
      tracking_status: 'EM_PREPARACAO',
      three_way_match_status: 'PENDENTE',
      three_way_match: {
        po_amount_kz: 185000,
        delivery_note_ref: 'GR-AO-2026-0088',
        delivery_note_date: new Date(Date.now() - 3600000 * 2).toISOString().slice(0, 10),
        delivery_qty_ok: true,
        alerts: ['Fatura do fornecedor em falta.'],
        audit_note: 'Aguardando receção da fatura fiscal para conclusão do 3-Way Matching.',
      },
      estimated_delivery: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
      total_kz: 185000,
      items: [{ name: 'Cinta PP 9 mm para arquear', quantity: 5, unit: 'rolo' }],
      notes: 'Ordem de compra inicial emitida para validação do rastreamento PR #327.',
      created_at: new Date(Date.now() - 3600000 * 4).toISOString(),
      updated_at: new Date(Date.now() - 3600000).toISOString(),
    },
  ],
  formSubmissions: [
    {
      id: 'form_seed_01',
      reference: 'FRM-AO-2026-0001',
      formType: 'quote',
      sourcePage: '/source-ao/index.html',
      sourceOrigin: 'https://comercialhmatiasps.com',
      name: 'Carlos Domingos',
      company: 'Construtora Viana Sul, Lda',
      email: 'compras@vianasul.ao',
      phone: '+244 923 441 900',
      location: 'Viana, Luanda',
      subject: 'Pedido de cotação para cinta PP e filme stretch',
      message: 'Necessitamos cotação para 20 rolos de cinta PP 9 mm e 12 bobines de filme stretch para entrega esta semana em Viana.',
      fields: { urgency: 'urgent', delivery_location: 'Viana, Luanda', quantity: '20 rolos' },
      status: 'new',
      createdAt: new Date(Date.now() - 3600000 * 1.5).toISOString(),
      updatedAt: new Date(Date.now() - 3600000 * 1.5).toISOString(),
    }
  ],
  gameState: {
    serverStatus: 'ONLINE',
    serverName: 'Source AO Master Realm (comercialhmatiasps.com)',
    gameVersion: 'v2.9.0-build.125',
    activePlayersCount: 148,
    xpMultiplier: 2.0,
    dropMultiplier: 1.5,
    worldEvent: 'Torneo Abierto de Gladiadores en Banderbill',
    lastWorldEventTime: new Date(Date.now() - 3600000).toISOString(),
    dayNightCycle: 'DAY',
  },
  apiKeys: [],
  users: [
    {
      id: 'usr_matias_admin_01',
      username: 'matias_admin',
      email: 'matias500.MHF@gmail.com',
      passwordHash: '', // Provision through the protected bootstrap flow.
      role: 'admin',
      displayName: 'Matias H. PS (Director)',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
      createdAt: new Date(Date.now() - 86400000 * 60).toISOString(),
      lastLoginAt: new Date().toISOString(),
      metadata: { department: 'Core Development', project: 'Source AO' }
    },
    {
      id: 'usr_valkyrie_player_02',
      username: 'valkyrie_warrior',
      email: 'valkyrie@source-ao.game',
      passwordHash: '', // No demo credentials.
      role: 'player',
      displayName: 'Valquiria Real',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
      createdAt: new Date(Date.now() - 86400000 * 14).toISOString(),
      lastLoginAt: new Date(Date.now() - 1800000).toISOString(),
    },
    {
      id: 'usr_elrond_dev_03',
      username: 'archmage_elrond',
      email: 'elrond@source-ao.game',
      passwordHash: '', // No demo credentials.
      role: 'developer',
      displayName: 'Archmage Elrond',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150',
      createdAt: new Date(Date.now() - 86400000 * 25).toISOString(),
      lastLoginAt: new Date(Date.now() - 8640000).toISOString(),
    }
  ],
  characters: [
    {
      id: 'char_matias_hero',
      userId: 'usr_matias_admin_01',
      name: 'Don Matias',
      characterClass: 'Paladín',
      level: 50,
      experience: 2500000,
      gold: 1540000,
      health: { current: 480, max: 480 },
      mana: { current: 1200, max: 1200 },
      energy: { current: 100, max: 100 },
      position: { map: 'Ullathorpe Ciudad', x: 50, y: 48 },
      inventory: [
        { id: 'item_1', name: 'Espada de Plata Sagrada', quantity: 1, equipped: true },
        { id: 'item_2', name: 'Armadura Real Completa', quantity: 1, equipped: true },
        { id: 'item_3', name: 'Escudo de Dragón Dorado', quantity: 1, equipped: true },
        { id: 'item_4', name: 'Poción de Vida Roja Gran Reserva', quantity: 200, equipped: false },
        { id: 'item_5', name: 'Poción de Maná Azul Mística', quantity: 350, equipped: false }
      ],
      updatedAt: new Date().toISOString(),
      revision: 104,
    },
    {
      id: 'char_valk_hunter',
      userId: 'usr_valkyrie_player_02',
      name: 'Valkyrie Hunter',
      characterClass: 'Cazador',
      level: 34,
      experience: 640000,
      gold: 89000,
      health: { current: 310, max: 310 },
      mana: { current: 200, max: 200 },
      energy: { current: 100, max: 100 },
      position: { map: 'Bosque Élfico Lindos', x: 22, y: 84 },
      inventory: [
        { id: 'item_bow', name: 'Arco Compuesto de Roble', quantity: 1, equipped: true },
        { id: 'item_arrows', name: 'Flechas Paralizantes', quantity: 450, equipped: true },
        { id: 'item_pot', name: 'Poción de Vida', quantity: 50, equipped: false }
      ],
      updatedAt: new Date(Date.now() - 3600000).toISOString(),
      revision: 88,
    }
  ],
  syncRecords: [
    {
      id: 'sync_pref_usr_matias',
      collection: 'user_preferences',
      userId: 'usr_matias_admin_01',
      data: {
        theme: 'dark-cyber',
        soundVolume: 80,
        musicVolume: 65,
        resolution: '1920x1080',
        fastCast: true,
        autoLoot: true,
        macroKeys: { F1: 'Heal', F2: 'ManaShield', F3: 'Attack' }
      },
      revision: 102,
      updatedAt: new Date(Date.now() - 7200000).toISOString(),
    },
    {
      id: 'sync_save_slot_1',
      collection: 'cloud_saves',
      userId: 'usr_matias_admin_01',
      data: {
        saveSlot: 1,
        title: 'Entrada Mazmorra de Marabel',
        playtimeSeconds: 43200,
        partyMembers: ['Don Matias', 'Archmage Elrond'],
        questProgress: { 'caza_dragones': 'COMPLETED', 'salvar_princesa': 'IN_PROGRESS' }
      },
      revision: 103,
      updatedAt: new Date(Date.now() - 14400000).toISOString(),
    }
  ],
  auditLogs: [
    {
      id: 'log_seed_01',
      timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
      action: 'API_SYSTEM_BOOT',
      ip: '127.0.0.1',
      details: 'Source AO Gateway initialized with persistent sync layer for comercialhmatiasps.com'
    },
    {
      id: 'log_seed_02',
      timestamp: new Date(Date.now() - 1800000).toISOString(),
      action: 'AUTH_SUCCESS',
      userId: 'usr_matias_admin_01',
      ip: '190.220.14.82',
      details: 'User matias_admin authenticated via session token'
    }
  ],
  syncHistory: [
    {
      id: 'synch_seed_01',
      revision: 101,
      timestamp: new Date(Date.now() - 3600000 * 3.5).toISOString(),
      collection: 'characters',
      action: 'PUSH_MERGE',
      userId: 'usr_matias_admin_01',
      itemsCount: 1,
      conflictResolution: 'merge',
      status: 'SUCCESS',
      details: 'Synced character inventory & stats (Level 50 Paladin Don Matias)'
    },
    {
      id: 'synch_seed_02',
      revision: 102,
      timestamp: new Date(Date.now() - 3600000 * 2.2).toISOString(),
      collection: 'user_preferences',
      action: 'PUSH_MERGE',
      userId: 'usr_matias_admin_01',
      itemsCount: 1,
      conflictResolution: 'merge',
      status: 'SUCCESS',
      details: 'Updated client audio, resolution and fastCast spell hotkeys'
    },
    {
      id: 'synch_seed_03',
      revision: 103,
      timestamp: new Date(Date.now() - 3600000 * 1.1).toISOString(),
      collection: 'cloud_saves',
      action: 'PUSH_MERGE',
      userId: 'usr_matias_admin_01',
      itemsCount: 1,
      conflictResolution: 'merge',
      status: 'SUCCESS',
      details: 'Cloud save slot 1: Waypoint Entrada Mazmorra de Marabel'
    },
    {
      id: 'synch_seed_04',
      revision: 104,
      timestamp: new Date(Date.now() - 900000).toISOString(),
      collection: 'characters',
      action: 'PUSH_MERGE',
      userId: 'usr_valkyrie_player_02',
      itemsCount: 1,
      conflictResolution: 'merge',
      status: 'SUCCESS',
      details: 'Coordinates updated: Bosque Élfico Lindos (x:22, y:84)'
    }
  ]
});

class DatabaseManager {
  private data: DatabaseSchema;

  constructor() {
    this.data = this.loadData();
  }

  private loadData(): DatabaseSchema {
    try {
      if (fs.existsSync(DB_FILE_PATH)) {
        const fileContent = fs.readFileSync(DB_FILE_PATH, 'utf-8');
        const parsed = JSON.parse(fileContent);
        let changed = false;
        if (!parsed.syncHistory || !Array.isArray(parsed.syncHistory)) {
          parsed.syncHistory = getInitialSeed().syncHistory || [];
          changed = true;
        }
        if (!parsed.formSubmissions || !Array.isArray(parsed.formSubmissions)) {
          parsed.formSubmissions = getInitialSeed().formSubmissions || [];
          changed = true;
        }
        if (!parsed.sourcingRequests || !Array.isArray(parsed.sourcingRequests)) {
          parsed.sourcingRequests = [];
          changed = true;
        }
        if (typeof parsed.sourcingRfqCounter !== 'number') {
          parsed.sourcingRfqCounter = 42;
          changed = true;
        }
        if (!parsed.githubConfig || !parsed.githubConfig.repo) {
          parsed.githubConfig = { repo: 'matias500mhf-star/hmatias-website', prNumber: parsed.githubConfig?.prNumber || 327 };
          changed = true;
        }
        if (!parsed.partnerApplications || !Array.isArray(parsed.partnerApplications)) {
          parsed.partnerApplications = [];
          changed = true;
        }
        if (!parsed.purchaseOrders || !Array.isArray(parsed.purchaseOrders) || parsed.purchaseOrders.length === 0) {
          parsed.purchaseOrders = getInitialSeed().purchaseOrders || [];
          changed = true;
        }
        // Remove the known demo PO bearer token from persisted seed data.
        if (Array.isArray(parsed.purchaseOrders)) {
          let poTokensChanged = false;
          parsed.purchaseOrders = parsed.purchaseOrders.map((po: any) => {
            if (po?.client_token === 'po_tok_hmatias_demo_2026') {
              poTokensChanged = true;
              return { ...po, client_token: '' };
            }
            return po;
          });
          if (poTokensChanged) changed = true;
        }
        // Legacy API keys were stored in plaintext and may have been exposed in repository history.
        if (Array.isArray(parsed.apiKeys) && parsed.apiKeys.length > 0) {
          parsed.apiKeys = [];
          changed = true;
        }
        // Wildcard CORS is never accepted; allowed origins are configured explicitly at runtime.
        if (Array.isArray(parsed.allowedOrigins) && parsed.allowedOrigins.includes('*')) {
          parsed.allowedOrigins = parsed.allowedOrigins.filter((origin: string) => origin !== '*');
          changed = true;
        }
        if (changed) this.persist(parsed);
        return parsed;
      }
    } catch (err) {
      console.warn('Could not read existing database file, falling back to initial seed:', err);
    }
    const initial = getInitialSeed();
    this.persist(initial);
    return initial;
  }

  private persist(dataToSave: DatabaseSchema) {
    try {
      fs.writeFileSync(DB_FILE_PATH, JSON.stringify(dataToSave, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to write database file:', err);
    }
  }

  public getSnapshot(): DatabaseSchema {
    return this.data;
  }

  public resetToDefault(): DatabaseSchema {
    this.data = getInitialSeed();
    this.persist(this.data);
    return this.data;
  }

  public incrementRevision(): number {
    this.data.currentRevision += 1;
    this.persist(this.data);
    return this.data.currentRevision;
  }

  // --- Auth & Users ---
  public getUsers(): User[] {
    return this.data.users;
  }

  public findUserById(id: string): User | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  public findUserByUsernameOrEmail(identifier: string): User | undefined {
    const clean = identifier.trim().toLowerCase();
    return this.data.users.find(
      (u) => u.username.toLowerCase() === clean || u.email.toLowerCase() === clean
    );
  }

  public createUser(user: Omit<User, 'id' | 'createdAt' | 'lastLoginAt'>): User {
    const newUser: User = {
      ...user,
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
    this.data.users.push(newUser);
    this.incrementRevision();
    this.addAuditLog('USER_REGISTERED', newUser.id, 'New user account registered');
    return newUser;
  }

  public updateUserLastLogin(userId: string) {
    const user = this.findUserById(userId);
    if (user) {
      user.lastLoginAt = new Date().toISOString();
      this.persist(this.data);
    }
  }

  public updateUserPasswordHash(userId: string, passwordHash: string): boolean {
    const user = this.findUserById(userId);
    if (!user || !passwordHash.startsWith('scrypt' + '$')) return false;
    user.passwordHash = passwordHash;
    this.incrementRevision();
    this.addAuditLog('AUTH_PASSWORD_BOOTSTRAPPED', user.id, 'Administrator password initialized through protected bootstrap.');
    return true;
  }
  // --- API Keys ---
  public getApiKeys(): ApiKey[] {
    return this.data.apiKeys;
  }

  public validateApiKey(keyStr: string): ApiKey | undefined {
    const key = this.data.apiKeys.find((k) => k.key === keyStr);
    if (key) {
      key.lastUsedAt = new Date().toISOString();
      this.persist(this.data);
    }
    return key;
  }

  public createApiKey(name: string, scopes: string[]): ApiKey {
    const newKey: ApiKey = {
      id: `key_${Date.now()}`,
      key: `sao_live_${Math.random().toString(36).substring(2, 10)}_${Date.now().toString(36)}`,
      name,
      scopes,
      createdAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString(),
    };
    this.data.apiKeys.push(newKey);
    this.persist(this.data);
    this.addAuditLog('API_KEY_CREATED', undefined, `Generated API Key '${name}' with scopes: ${scopes.join(', ')}`);
    return newKey;
  }

  public deleteApiKey(id: string): boolean {
    const initialLen = this.data.apiKeys.length;
    this.data.apiKeys = this.data.apiKeys.filter((k) => k.id !== id);
    const deleted = this.data.apiKeys.length < initialLen;
    if (deleted) {
      this.persist(this.data);
      this.addAuditLog('API_KEY_REVOKED', undefined, `Revoked API Key id: ${id}`);
    }
    return deleted;
  }

  // --- Characters ---
  public getCharacters(userId?: string): Character[] {
    if (userId) {
      return this.data.characters.filter((c) => c.userId === userId);
    }
    return this.data.characters;
  }

  public upsertCharacter(char: Partial<Character> & { name: string; userId: string }): Character {
    const existingIdx = this.data.characters.findIndex(
      (c) => (char.id && c.id === char.id) || (c.userId === char.userId && c.name.toLowerCase() === char.name.toLowerCase())
    );

    const revision = this.incrementRevision();
    const now = new Date().toISOString();

    if (existingIdx >= 0) {
      const updated: Character = {
        ...this.data.characters[existingIdx],
        ...char,
        revision,
        updatedAt: now,
      };
      this.data.characters[existingIdx] = updated;
      this.persist(this.data);
      return updated;
    } else {
      const newChar: Character = {
        id: char.id || `char_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        userId: char.userId,
        name: char.name,
        characterClass: char.characterClass || 'Guerrero',
        level: char.level || 1,
        experience: char.experience || 0,
        gold: char.gold || 1000,
        health: char.health || { current: 100, max: 100 },
        mana: char.mana || { current: 50, max: 50 },
        energy: char.energy || { current: 100, max: 100 },
        position: char.position || { map: 'Ullathorpe Ciudad', x: 50, y: 50 },
        inventory: char.inventory || [
          { id: 'it_sword_wood', name: 'Daga Básica de Caza', quantity: 1, equipped: true },
          { id: 'it_bread', name: 'Ración de Pan de Viaje', quantity: 10, equipped: false }
        ],
        updatedAt: now,
        revision,
      };
      this.data.characters.push(newChar);
      this.persist(this.data);
      return newChar;
    }
  }

  // --- Data Synchronization (Push & Pull) ---
  public getSyncRecords(collection?: string, userId?: string, sinceRevision = 0): SyncRecord[] {
    return this.data.syncRecords.filter((rec) => {
      if (collection && rec.collection !== collection) return false;
      if (userId && rec.userId !== userId) return false;
      if (rec.revision <= sinceRevision) return false;
      return true;
    });
  }

  public pushSyncItem(params: {
    id?: string;
    collection: string;
    userId: string;
    data: any;
    isDeleted?: boolean;
    conflictResolution?: 'server_wins' | 'client_wins' | 'merge';
  }): { record: SyncRecord; conflictResolved: boolean } {
    const id = params.id || `sync_${params.collection}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const existingIdx = this.data.syncRecords.findIndex((r) => r.id === id);
    const revision = this.incrementRevision();
    const now = new Date().toISOString();
    let conflictResolved = false;

    if (existingIdx >= 0) {
      const existing = this.data.syncRecords[existingIdx];
      let finalData = params.data;

      if (params.conflictResolution === 'merge' && typeof existing.data === 'object' && typeof params.data === 'object') {
        finalData = { ...existing.data, ...params.data };
        conflictResolved = true;
      } else if (params.conflictResolution === 'server_wins') {
        finalData = existing.data;
        conflictResolved = true;
      }

      const updated: SyncRecord = {
        ...existing,
        data: finalData,
        isDeleted: params.isDeleted ?? existing.isDeleted,
        revision,
        updatedAt: now,
      };
      this.data.syncRecords[existingIdx] = updated;
      this.persist(this.data);
      return { record: updated, conflictResolved };
    } else {
      const newRecord: SyncRecord = {
        id,
        collection: params.collection,
        userId: params.userId,
        data: params.data,
        isDeleted: params.isDeleted || false,
        revision,
        updatedAt: now,
      };
      this.data.syncRecords.push(newRecord);
      this.persist(this.data);
      return { record: newRecord, conflictResolved: false };
    }
  }

  public deleteSyncItem(id: string): boolean {
    const existing = this.data.syncRecords.find((r) => r.id === id);
    if (!existing) return false;
    existing.isDeleted = true;
    existing.revision = this.incrementRevision();
    existing.updatedAt = new Date().toISOString();
    this.persist(this.data);
    return true;
  }

  // --- Game State & Realtime config ---
  public getGameState(): GameState {
    return this.data.gameState;
  }

  public updateGameState(patch: Partial<GameState>): GameState {
    this.data.gameState = { ...this.data.gameState, ...patch };
    this.incrementRevision();
    this.persist(this.data);
    return this.data.gameState;
  }

  // --- Allowed Origins (CORS) ---
  public getAllowedOrigins(): string[] {
    return this.data.allowedOrigins;
  }

  public addAllowedOrigin(origin: string): string[] {
    if (!this.data.allowedOrigins.includes(origin)) {
      this.data.allowedOrigins.push(origin);
      this.persist(this.data);
    }
    return this.data.allowedOrigins;
  }

  // --- Audit Logs ---
  public getAuditLogs(limit = 50): AuditLog[] {
    return this.data.auditLogs.slice(-limit).reverse();
  }

  public addAuditLog(action: string, userId: string | undefined, details: string, ip = '127.0.0.1') {
    const log: AuditLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      action,
      userId,
      ip,
      details,
    };
    this.data.auditLogs.push(log);
    // Keep max 200 logs
    if (this.data.auditLogs.length > 200) {
      this.data.auditLogs = this.data.auditLogs.slice(-200);
    }
    this.persist(this.data);
  }

  // --- Synchronization History & CSV Export ---
  public getSyncHistory(limit = 100, collection?: string): SyncHistoryEntry[] {
    let list = this.data.syncHistory || [];
    if (collection) {
      list = list.filter((item) => item.collection === collection);
    }
    return list.slice(-limit).reverse();
  }

  public addSyncHistory(
    entry: Omit<SyncHistoryEntry, 'id' | 'timestamp'> & { id?: string; timestamp?: string }
  ): SyncHistoryEntry {
    if (!this.data.syncHistory) {
      this.data.syncHistory = [];
    }
    const item: SyncHistoryEntry = {
      id: entry.id || `synch_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: entry.timestamp || new Date().toISOString(),
      revision: entry.revision,
      collection: entry.collection,
      action: entry.action,
      userId: entry.userId,
      itemsCount: entry.itemsCount,
      conflictResolution: entry.conflictResolution,
      status: entry.status,
      details: entry.details,
    };
    this.data.syncHistory.push(item);
    // Keep max 250 history items
    if (this.data.syncHistory.length > 250) {
      this.data.syncHistory = this.data.syncHistory.slice(-250);
    }
    this.persist(this.data);
    return item;
  }

  public formatSyncHistoryCSV(history?: SyncHistoryEntry[]): string {
    const items = history || this.getSyncHistory(200);
    const headers = [
      'Revision',
      'Transaction_ID',
      'Timestamp_ISO',
      'Date_Formatted',
      'Collection',
      'Action',
      'User_ID',
      'Items_Count',
      'Conflict_Resolution',
      'Status',
      'Details'
    ];

    const escapeCSV = (val: any) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = items.map((item) => [
      item.revision ?? '',
      escapeCSV(item.id),
      escapeCSV(item.timestamp),
      escapeCSV(new Date(item.timestamp).toLocaleString('en-US')),
      escapeCSV(item.collection),
      escapeCSV(item.action),
      escapeCSV(item.userId),
      item.itemsCount ?? 1,
      escapeCSV(item.conflictResolution),
      escapeCSV(item.status),
      escapeCSV(item.details),
    ].join(','));

    return [headers.join(','), ...rows].join('\r\n');
  }

  // --- Persisted Sourcing Requests (RFQs) ---
  public getSourcingRequestsStore(): any[] {
    return this.data.sourcingRequests || [];
  }

  public saveSourcingRequestsStore(requests: any[], counter?: number) {
    this.data.sourcingRequests = requests;
    if (typeof counter === 'number') {
      this.data.sourcingRfqCounter = counter;
    }
    this.persist(this.data);
  }

  public getSourcingRfqCounter(): number {
    return this.data.sourcingRfqCounter || 42;
  }

  // --- Website Forms Submissions ---
  public getFormSubmissions(limit = 100, formType?: string): FormSubmission[] {
    let list = this.data.formSubmissions || [];
    if (formType && formType !== 'ALL') {
      list = list.filter((f) => f.formType === formType);
    }
    return list.slice(0, limit);
  }

  public findFormSubmissionById(id: string): FormSubmission | undefined {
    return (this.data.formSubmissions || []).find((f) => f.id === id);
  }

  public addFormSubmission(entry: Omit<FormSubmission, 'id' | 'reference' | 'createdAt' | 'updatedAt' | 'status'> & { status?: FormSubmission['status'] }): FormSubmission {
    if (!this.data.formSubmissions) {
      this.data.formSubmissions = [];
    }
    const now = new Date().toISOString();
    const seq = this.data.formSubmissions.length + 1;
    const submission: FormSubmission = {
      id: `form_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      reference: `FRM-AO-2026-${String(seq).padStart(4, '0')}`,
      formType: entry.formType || 'contact',
      sourcePage: entry.sourcePage || '/source-ao/index.html',
      sourceOrigin: entry.sourceOrigin || 'https://comercialhmatiasps.com',
      name: entry.name || 'Visitante',
      company: entry.company,
      email: entry.email,
      phone: entry.phone,
      location: entry.location || 'Luanda',
      subject: entry.subject,
      message: entry.message || '',
      fields: entry.fields || {},
      status: entry.status || 'new',
      createdAt: now,
      updatedAt: now,
    };
    this.data.formSubmissions.unshift(submission);
    if (this.data.formSubmissions.length > 300) {
      this.data.formSubmissions = this.data.formSubmissions.slice(0, 300);
    }
    this.persist(this.data);
    return submission;
  }

  public updateFormSubmission(id: string, patch: Partial<FormSubmission>): FormSubmission | null {
    const list = this.data.formSubmissions || [];
    const idx = list.findIndex((f) => f.id === id);
    if (idx < 0) return null;
    list[idx] = {
      ...list[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.persist(this.data);
    return list[idx];
  }

  public formatFormSubmissionsCSV(items?: FormSubmission[]): string {
    const list = items || this.getFormSubmissions(300);
    const headers = [
      'Reference',
      'ID',
      'Form_Type',
      'Status',
      'Name',
      'Company',
      'Email',
      'Phone',
      'Location',
      'Subject',
      'Message',
      'Source_Page',
      'Linked_RFQ',
      'Created_At',
    ];
    const escapeCSV = (val: any) => {
      if (val === null || val === undefined) return '""';
      return `"${String(val).replace(/"/g, '""')}"`;
    };
    const rows = list.map((f) =>
      [
        escapeCSV(f.reference),
        escapeCSV(f.id),
        escapeCSV(f.formType),
        escapeCSV(f.status),
        escapeCSV(f.name),
        escapeCSV(f.company || ''),
        escapeCSV(f.email || ''),
        escapeCSV(f.phone || ''),
        escapeCSV(f.location || ''),
        escapeCSV(f.subject || ''),
        escapeCSV(f.message),
        escapeCSV(f.sourcePage),
        escapeCSV(f.linkedRfqReference || ''),
        escapeCSV(f.createdAt),
      ].join(',')
    );
    return [headers.join(','), ...rows].join('\r\n');
  }

  // --- GitHub PR #327 Config ---
  public getGithubConfig() {
    const cfg = this.data.githubConfig;
    if (!cfg || !cfg.repo) {
      return { repo: 'matias500mhf-star/hmatias-website', prNumber: cfg?.prNumber || 327 };
    }
    return cfg;
  }

  public setGithubConfig(repo: string, prNumber = 327) {
    this.data.githubConfig = {
      repo,
      prNumber,
      lastCheckedAt: new Date().toISOString(),
    };
    this.persist(this.data);
    return this.data.githubConfig;
  }

  // --- Partner Applications (/api/partner-applications) ---
  public getPartnerApplications(limit = 100): PartnerApplication[] {
    return (this.data.partnerApplications || []).slice(0, limit);
  }

  public findPartnerByRegistration(registrationNumber: string): PartnerApplication | undefined {
    const clean = registrationNumber.trim().toUpperCase();
    return (this.data.partnerApplications || []).find(
      (p) => p.registrationNumber.trim().toUpperCase() === clean
    );
  }

  public addPartnerApplication(
    entry: Omit<PartnerApplication, 'id' | 'reference' | 'status' | 'createdAt' | 'updatedAt'>
  ): PartnerApplication {
    if (!this.data.partnerApplications) {
      this.data.partnerApplications = [];
    }
    const now = new Date().toISOString();
    const seq = this.data.partnerApplications.length + 1;
    const application: PartnerApplication = {
      ...entry,
      id: `prt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      reference: `PRT-AO-2026-${String(seq).padStart(4, '0')}`,
      status: 'received',
      createdAt: now,
      updatedAt: now,
    };
    this.data.partnerApplications.unshift(application);
    this.persist(this.data);
    return application;
  }

  public updatePartnerApplication(id: string, patch: Partial<PartnerApplication>): PartnerApplication | null {
    const list = this.data.partnerApplications || [];
    const idx = list.findIndex((p) => p.id === id || p.reference.toLowerCase() === id.trim().toLowerCase());
    if (idx < 0) return null;
    list[idx] = {
      ...list[idx],
      ...patch,
      id: list[idx].id,
      reference: list[idx].reference,
      updatedAt: new Date().toISOString(),
    };
    this.persist(this.data);
    return list[idx];
  }

  // --- Purchase Orders (/api/purchase-orders/:id) ---
  public getPurchaseOrders(): PurchaseOrder[] {
    return this.data.purchaseOrders || [];
  }

  public findPurchaseOrderByIdOrCode(idOrCode: string): PurchaseOrder | undefined {
    const needle = idOrCode.trim().toLowerCase();
    return (this.data.purchaseOrders || []).find(
      (po) => po.id.toLowerCase() === needle || po.po_code.toLowerCase() === needle
    );
  }

  public addPurchaseOrder(
    entry: Partial<Omit<PurchaseOrder, 'id' | 'po_code' | 'client_token' | 'created_at' | 'updated_at'>> & {
      supplier_name: string;
      location: string;
    }
  ): PurchaseOrder {
    if (!this.data.purchaseOrders) {
      this.data.purchaseOrders = [];
    }
    const now = new Date().toISOString();
    const seq = this.data.purchaseOrders.length + 1;
    const poCode = `PO-AO-2026-${String(seq).padStart(4, '0')}`;
    const evaluated = evaluateThreeWayMatch(entry.total_kz, entry.three_way_match);
    const po: PurchaseOrder = {
      id: `po_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      po_code: poCode,
      client_token: `po_tok_${Math.random().toString(36).substring(2, 14)}`,
      rfq_reference: entry.rfq_reference,
      supplier_name: entry.supplier_name,
      location: entry.location,
      tracking_status: entry.tracking_status || 'PO_EMITIDA',
      three_way_match_status: entry.three_way_match_status || evaluated.status,
      three_way_match: evaluated.details,
      estimated_delivery: entry.estimated_delivery || new Date(Date.now() + 86400000 * 5).toISOString().slice(0, 10),
      total_kz: entry.total_kz,
      items: entry.items || [],
      notes: entry.notes,
      created_at: now,
      updated_at: now,
    };
    this.data.purchaseOrders.unshift(po);
    this.persist(this.data);
    return po;
  }

  public updatePurchaseOrder(idOrCode: string, patch: Partial<PurchaseOrder>): PurchaseOrder | null {
    const list = this.data.purchaseOrders || [];
    const needle = idOrCode.trim().toLowerCase();
    const idx = list.findIndex((po) => po.id.toLowerCase() === needle || po.po_code.toLowerCase() === needle);
    if (idx < 0) return null;
    const current = list[idx];
    const nextTotal = patch.total_kz !== undefined ? patch.total_kz : current.total_kz;
    let nextThreeWay = current.three_way_match;
    let nextThreeWayStatus = patch.three_way_match_status || current.three_way_match_status;

    if (patch.three_way_match) {
      const merged = { ...(current.three_way_match || {}), ...patch.three_way_match };
      const evaluated = evaluateThreeWayMatch(nextTotal, merged);
      nextThreeWay = {
        ...evaluated.details,
        verified_at: new Date().toISOString(),
      };
      if (!patch.three_way_match_status) {
        nextThreeWayStatus = evaluated.status;
      }
    }

    list[idx] = {
      ...current,
      ...patch,
      three_way_match: nextThreeWay,
      three_way_match_status: nextThreeWayStatus,
      id: current.id,
      po_code: current.po_code,
      client_token: current.client_token,
      updated_at: new Date().toISOString(),
    };
    this.persist(this.data);
    return list[idx];
  }
}

export const db = new DatabaseManager();
)) return false;
    user.passwordHash = passwordHash;
    this.incrementRevision();
    this.addAuditLog('AUTH_PASSWORD_BOOTSTRAPPED', user.id, 'Administrator password initialized through protected bootstrap.');
    return true;
  }

  // --- API Keys ---
  public getApiKeys(): ApiKey[] {
    return this.data.apiKeys;
  }

  public validateApiKey(keyStr: string): ApiKey | undefined {
    const key = this.data.apiKeys.find((k) => k.key === keyStr);
    if (key) {
      key.lastUsedAt = new Date().toISOString();
      this.persist(this.data);
    }
    return key;
  }

  public createApiKey(name: string, scopes: string[]): ApiKey {
    const newKey: ApiKey = {
      id: `key_${Date.now()}`,
      key: `sao_live_${Math.random().toString(36).substring(2, 10)}_${Date.now().toString(36)}`,
      name,
      scopes,
      createdAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString(),
    };
    this.data.apiKeys.push(newKey);
    this.persist(this.data);
    this.addAuditLog('API_KEY_CREATED', undefined, `Generated API Key '${name}' with scopes: ${scopes.join(', ')}`);
    return newKey;
  }

  public deleteApiKey(id: string): boolean {
    const initialLen = this.data.apiKeys.length;
    this.data.apiKeys = this.data.apiKeys.filter((k) => k.id !== id);
    const deleted = this.data.apiKeys.length < initialLen;
    if (deleted) {
      this.persist(this.data);
      this.addAuditLog('API_KEY_REVOKED', undefined, `Revoked API Key id: ${id}`);
    }
    return deleted;
  }

  // --- Characters ---
  public getCharacters(userId?: string): Character[] {
    if (userId) {
      return this.data.characters.filter((c) => c.userId === userId);
    }
    return this.data.characters;
  }

  public upsertCharacter(char: Partial<Character> & { name: string; userId: string }): Character {
    const existingIdx = this.data.characters.findIndex(
      (c) => (char.id && c.id === char.id) || (c.userId === char.userId && c.name.toLowerCase() === char.name.toLowerCase())
    );

    const revision = this.incrementRevision();
    const now = new Date().toISOString();

    if (existingIdx >= 0) {
      const updated: Character = {
        ...this.data.characters[existingIdx],
        ...char,
        revision,
        updatedAt: now,
      };
      this.data.characters[existingIdx] = updated;
      this.persist(this.data);
      return updated;
    } else {
      const newChar: Character = {
        id: char.id || `char_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        userId: char.userId,
        name: char.name,
        characterClass: char.characterClass || 'Guerrero',
        level: char.level || 1,
        experience: char.experience || 0,
        gold: char.gold || 1000,
        health: char.health || { current: 100, max: 100 },
        mana: char.mana || { current: 50, max: 50 },
        energy: char.energy || { current: 100, max: 100 },
        position: char.position || { map: 'Ullathorpe Ciudad', x: 50, y: 50 },
        inventory: char.inventory || [
          { id: 'it_sword_wood', name: 'Daga Básica de Caza', quantity: 1, equipped: true },
          { id: 'it_bread', name: 'Ración de Pan de Viaje', quantity: 10, equipped: false }
        ],
        updatedAt: now,
        revision,
      };
      this.data.characters.push(newChar);
      this.persist(this.data);
      return newChar;
    }
  }

  // --- Data Synchronization (Push & Pull) ---
  public getSyncRecords(collection?: string, userId?: string, sinceRevision = 0): SyncRecord[] {
    return this.data.syncRecords.filter((rec) => {
      if (collection && rec.collection !== collection) return false;
      if (userId && rec.userId !== userId) return false;
      if (rec.revision <= sinceRevision) return false;
      return true;
    });
  }

  public pushSyncItem(params: {
    id?: string;
    collection: string;
    userId: string;
    data: any;
    isDeleted?: boolean;
    conflictResolution?: 'server_wins' | 'client_wins' | 'merge';
  }): { record: SyncRecord; conflictResolved: boolean } {
    const id = params.id || `sync_${params.collection}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const existingIdx = this.data.syncRecords.findIndex((r) => r.id === id);
    const revision = this.incrementRevision();
    const now = new Date().toISOString();
    let conflictResolved = false;

    if (existingIdx >= 0) {
      const existing = this.data.syncRecords[existingIdx];
      let finalData = params.data;

      if (params.conflictResolution === 'merge' && typeof existing.data === 'object' && typeof params.data === 'object') {
        finalData = { ...existing.data, ...params.data };
        conflictResolved = true;
      } else if (params.conflictResolution === 'server_wins') {
        finalData = existing.data;
        conflictResolved = true;
      }

      const updated: SyncRecord = {
        ...existing,
        data: finalData,
        isDeleted: params.isDeleted ?? existing.isDeleted,
        revision,
        updatedAt: now,
      };
      this.data.syncRecords[existingIdx] = updated;
      this.persist(this.data);
      return { record: updated, conflictResolved };
    } else {
      const newRecord: SyncRecord = {
        id,
        collection: params.collection,
        userId: params.userId,
        data: params.data,
        isDeleted: params.isDeleted || false,
        revision,
        updatedAt: now,
      };
      this.data.syncRecords.push(newRecord);
      this.persist(this.data);
      return { record: newRecord, conflictResolved: false };
    }
  }

  public deleteSyncItem(id: string): boolean {
    const existing = this.data.syncRecords.find((r) => r.id === id);
    if (!existing) return false;
    existing.isDeleted = true;
    existing.revision = this.incrementRevision();
    existing.updatedAt = new Date().toISOString();
    this.persist(this.data);
    return true;
  }

  // --- Game State & Realtime config ---
  public getGameState(): GameState {
    return this.data.gameState;
  }

  public updateGameState(patch: Partial<GameState>): GameState {
    this.data.gameState = { ...this.data.gameState, ...patch };
    this.incrementRevision();
    this.persist(this.data);
    return this.data.gameState;
  }

  // --- Allowed Origins (CORS) ---
  public getAllowedOrigins(): string[] {
    return this.data.allowedOrigins;
  }

  public addAllowedOrigin(origin: string): string[] {
    if (!this.data.allowedOrigins.includes(origin)) {
      this.data.allowedOrigins.push(origin);
      this.persist(this.data);
    }
    return this.data.allowedOrigins;
  }

  // --- Audit Logs ---
  public getAuditLogs(limit = 50): AuditLog[] {
    return this.data.auditLogs.slice(-limit).reverse();
  }

  public addAuditLog(action: string, userId: string | undefined, details: string, ip = '127.0.0.1') {
    const log: AuditLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      action,
      userId,
      ip,
      details,
    };
    this.data.auditLogs.push(log);
    // Keep max 200 logs
    if (this.data.auditLogs.length > 200) {
      this.data.auditLogs = this.data.auditLogs.slice(-200);
    }
    this.persist(this.data);
  }

  // --- Synchronization History & CSV Export ---
  public getSyncHistory(limit = 100, collection?: string): SyncHistoryEntry[] {
    let list = this.data.syncHistory || [];
    if (collection) {
      list = list.filter((item) => item.collection === collection);
    }
    return list.slice(-limit).reverse();
  }

  public addSyncHistory(
    entry: Omit<SyncHistoryEntry, 'id' | 'timestamp'> & { id?: string; timestamp?: string }
  ): SyncHistoryEntry {
    if (!this.data.syncHistory) {
      this.data.syncHistory = [];
    }
    const item: SyncHistoryEntry = {
      id: entry.id || `synch_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: entry.timestamp || new Date().toISOString(),
      revision: entry.revision,
      collection: entry.collection,
      action: entry.action,
      userId: entry.userId,
      itemsCount: entry.itemsCount,
      conflictResolution: entry.conflictResolution,
      status: entry.status,
      details: entry.details,
    };
    this.data.syncHistory.push(item);
    // Keep max 250 history items
    if (this.data.syncHistory.length > 250) {
      this.data.syncHistory = this.data.syncHistory.slice(-250);
    }
    this.persist(this.data);
    return item;
  }

  public formatSyncHistoryCSV(history?: SyncHistoryEntry[]): string {
    const items = history || this.getSyncHistory(200);
    const headers = [
      'Revision',
      'Transaction_ID',
      'Timestamp_ISO',
      'Date_Formatted',
      'Collection',
      'Action',
      'User_ID',
      'Items_Count',
      'Conflict_Resolution',
      'Status',
      'Details'
    ];

    const escapeCSV = (val: any) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = items.map((item) => [
      item.revision ?? '',
      escapeCSV(item.id),
      escapeCSV(item.timestamp),
      escapeCSV(new Date(item.timestamp).toLocaleString('en-US')),
      escapeCSV(item.collection),
      escapeCSV(item.action),
      escapeCSV(item.userId),
      item.itemsCount ?? 1,
      escapeCSV(item.conflictResolution),
      escapeCSV(item.status),
      escapeCSV(item.details),
    ].join(','));

    return [headers.join(','), ...rows].join('\r\n');
  }

  // --- Persisted Sourcing Requests (RFQs) ---
  public getSourcingRequestsStore(): any[] {
    return this.data.sourcingRequests || [];
  }

  public saveSourcingRequestsStore(requests: any[], counter?: number) {
    this.data.sourcingRequests = requests;
    if (typeof counter === 'number') {
      this.data.sourcingRfqCounter = counter;
    }
    this.persist(this.data);
  }

  public getSourcingRfqCounter(): number {
    return this.data.sourcingRfqCounter || 42;
  }

  // --- Website Forms Submissions ---
  public getFormSubmissions(limit = 100, formType?: string): FormSubmission[] {
    let list = this.data.formSubmissions || [];
    if (formType && formType !== 'ALL') {
      list = list.filter((f) => f.formType === formType);
    }
    return list.slice(0, limit);
  }

  public findFormSubmissionById(id: string): FormSubmission | undefined {
    return (this.data.formSubmissions || []).find((f) => f.id === id);
  }

  public addFormSubmission(entry: Omit<FormSubmission, 'id' | 'reference' | 'createdAt' | 'updatedAt' | 'status'> & { status?: FormSubmission['status'] }): FormSubmission {
    if (!this.data.formSubmissions) {
      this.data.formSubmissions = [];
    }
    const now = new Date().toISOString();
    const seq = this.data.formSubmissions.length + 1;
    const submission: FormSubmission = {
      id: `form_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      reference: `FRM-AO-2026-${String(seq).padStart(4, '0')}`,
      formType: entry.formType || 'contact',
      sourcePage: entry.sourcePage || '/source-ao/index.html',
      sourceOrigin: entry.sourceOrigin || 'https://comercialhmatiasps.com',
      name: entry.name || 'Visitante',
      company: entry.company,
      email: entry.email,
      phone: entry.phone,
      location: entry.location || 'Luanda',
      subject: entry.subject,
      message: entry.message || '',
      fields: entry.fields || {},
      status: entry.status || 'new',
      createdAt: now,
      updatedAt: now,
    };
    this.data.formSubmissions.unshift(submission);
    if (this.data.formSubmissions.length > 300) {
      this.data.formSubmissions = this.data.formSubmissions.slice(0, 300);
    }
    this.persist(this.data);
    return submission;
  }

  public updateFormSubmission(id: string, patch: Partial<FormSubmission>): FormSubmission | null {
    const list = this.data.formSubmissions || [];
    const idx = list.findIndex((f) => f.id === id);
    if (idx < 0) return null;
    list[idx] = {
      ...list[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.persist(this.data);
    return list[idx];
  }

  public formatFormSubmissionsCSV(items?: FormSubmission[]): string {
    const list = items || this.getFormSubmissions(300);
    const headers = [
      'Reference',
      'ID',
      'Form_Type',
      'Status',
      'Name',
      'Company',
      'Email',
      'Phone',
      'Location',
      'Subject',
      'Message',
      'Source_Page',
      'Linked_RFQ',
      'Created_At',
    ];
    const escapeCSV = (val: any) => {
      if (val === null || val === undefined) return '""';
      return `"${String(val).replace(/"/g, '""')}"`;
    };
    const rows = list.map((f) =>
      [
        escapeCSV(f.reference),
        escapeCSV(f.id),
        escapeCSV(f.formType),
        escapeCSV(f.status),
        escapeCSV(f.name),
        escapeCSV(f.company || ''),
        escapeCSV(f.email || ''),
        escapeCSV(f.phone || ''),
        escapeCSV(f.location || ''),
        escapeCSV(f.subject || ''),
        escapeCSV(f.message),
        escapeCSV(f.sourcePage),
        escapeCSV(f.linkedRfqReference || ''),
        escapeCSV(f.createdAt),
      ].join(',')
    );
    return [headers.join(','), ...rows].join('\r\n');
  }

  // --- GitHub PR #327 Config ---
  public getGithubConfig() {
    const cfg = this.data.githubConfig;
    if (!cfg || !cfg.repo) {
      return { repo: 'matias500mhf-star/hmatias-website', prNumber: cfg?.prNumber || 327 };
    }
    return cfg;
  }

  public setGithubConfig(repo: string, prNumber = 327) {
    this.data.githubConfig = {
      repo,
      prNumber,
      lastCheckedAt: new Date().toISOString(),
    };
    this.persist(this.data);
    return this.data.githubConfig;
  }

  // --- Partner Applications (/api/partner-applications) ---
  public getPartnerApplications(limit = 100): PartnerApplication[] {
    return (this.data.partnerApplications || []).slice(0, limit);
  }

  public findPartnerByRegistration(registrationNumber: string): PartnerApplication | undefined {
    const clean = registrationNumber.trim().toUpperCase();
    return (this.data.partnerApplications || []).find(
      (p) => p.registrationNumber.trim().toUpperCase() === clean
    );
  }

  public addPartnerApplication(
    entry: Omit<PartnerApplication, 'id' | 'reference' | 'status' | 'createdAt' | 'updatedAt'>
  ): PartnerApplication {
    if (!this.data.partnerApplications) {
      this.data.partnerApplications = [];
    }
    const now = new Date().toISOString();
    const seq = this.data.partnerApplications.length + 1;
    const application: PartnerApplication = {
      ...entry,
      id: `prt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      reference: `PRT-AO-2026-${String(seq).padStart(4, '0')}`,
      status: 'received',
      createdAt: now,
      updatedAt: now,
    };
    this.data.partnerApplications.unshift(application);
    this.persist(this.data);
    return application;
  }

  public updatePartnerApplication(id: string, patch: Partial<PartnerApplication>): PartnerApplication | null {
    const list = this.data.partnerApplications || [];
    const idx = list.findIndex((p) => p.id === id || p.reference.toLowerCase() === id.trim().toLowerCase());
    if (idx < 0) return null;
    list[idx] = {
      ...list[idx],
      ...patch,
      id: list[idx].id,
      reference: list[idx].reference,
      updatedAt: new Date().toISOString(),
    };
    this.persist(this.data);
    return list[idx];
  }

  // --- Purchase Orders (/api/purchase-orders/:id) ---
  public getPurchaseOrders(): PurchaseOrder[] {
    return this.data.purchaseOrders || [];
  }

  public findPurchaseOrderByIdOrCode(idOrCode: string): PurchaseOrder | undefined {
    const needle = idOrCode.trim().toLowerCase();
    return (this.data.purchaseOrders || []).find(
      (po) => po.id.toLowerCase() === needle || po.po_code.toLowerCase() === needle
    );
  }

  public addPurchaseOrder(
    entry: Partial<Omit<PurchaseOrder, 'id' | 'po_code' | 'client_token' | 'created_at' | 'updated_at'>> & {
      supplier_name: string;
      location: string;
    }
  ): PurchaseOrder {
    if (!this.data.purchaseOrders) {
      this.data.purchaseOrders = [];
    }
    const now = new Date().toISOString();
    const seq = this.data.purchaseOrders.length + 1;
    const poCode = `PO-AO-2026-${String(seq).padStart(4, '0')}`;
    const evaluated = evaluateThreeWayMatch(entry.total_kz, entry.three_way_match);
    const po: PurchaseOrder = {
      id: `po_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      po_code: poCode,
      client_token: `po_tok_${Math.random().toString(36).substring(2, 14)}`,
      rfq_reference: entry.rfq_reference,
      supplier_name: entry.supplier_name,
      location: entry.location,
      tracking_status: entry.tracking_status || 'PO_EMITIDA',
      three_way_match_status: entry.three_way_match_status || evaluated.status,
      three_way_match: evaluated.details,
      estimated_delivery: entry.estimated_delivery || new Date(Date.now() + 86400000 * 5).toISOString().slice(0, 10),
      total_kz: entry.total_kz,
      items: entry.items || [],
      notes: entry.notes,
      created_at: now,
      updated_at: now,
    };
    this.data.purchaseOrders.unshift(po);
    this.persist(this.data);
    return po;
  }

  public updatePurchaseOrder(idOrCode: string, patch: Partial<PurchaseOrder>): PurchaseOrder | null {
    const list = this.data.purchaseOrders || [];
    const needle = idOrCode.trim().toLowerCase();
    const idx = list.findIndex((po) => po.id.toLowerCase() === needle || po.po_code.toLowerCase() === needle);
    if (idx < 0) return null;
    const current = list[idx];
    const nextTotal = patch.total_kz !== undefined ? patch.total_kz : current.total_kz;
    let nextThreeWay = current.three_way_match;
    let nextThreeWayStatus = patch.three_way_match_status || current.three_way_match_status;

    if (patch.three_way_match) {
      const merged = { ...(current.three_way_match || {}), ...patch.three_way_match };
      const evaluated = evaluateThreeWayMatch(nextTotal, merged);
      nextThreeWay = {
        ...evaluated.details,
        verified_at: new Date().toISOString(),
      };
      if (!patch.three_way_match_status) {
        nextThreeWayStatus = evaluated.status;
      }
    }

    list[idx] = {
      ...current,
      ...patch,
      three_way_match: nextThreeWay,
      three_way_match_status: nextThreeWayStatus,
      id: current.id,
      po_code: current.po_code,
      client_token: current.client_token,
      updated_at: new Date().toISOString(),
    };
    this.persist(this.data);
    return list[idx];
  }
}

export const db = new DatabaseManager();
