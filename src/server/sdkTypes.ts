/**
 * TypeScript Type Definitions for Source AO Client SDK
 * Served at /source-ao-sdk.d.ts
 */

export const SOURCE_AO_SDK_D_TS = `/**
 * Source AO Commercial Client SDK Definitions
 * For integration with https://comercialhmatiasps.com/source-ao/index.html
 */

export interface SourceAOConfig {
  apiUrl?: string;
  apiKey?: string;
  token?: string;
  autoConnectRealtime?: boolean;
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  role: 'player' | 'developer' | 'admin';
  displayName: string;
  avatarUrl?: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface AuthResponse {
  success: boolean;
  token: string;
  user: UserProfile;
  message?: string;
}

export interface SyncPushOptions {
  conflictResolution?: 'merge' | 'client_wins' | 'server_wins';
}

export interface SyncPushResult<T = any> {
  success: boolean;
  collection: string;
  syncedCount: number;
  conflictsResolvedCount: number;
  newRevision: number;
  serverTimestamp: string;
  results: T[];
}

export interface SyncPullResult<T = any> {
  success: boolean;
  collection: string;
  sinceRevision: number;
  latestRevision: number;
  serverTimestamp: string;
  items: T[];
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
  status: 'SUCCESS' | 'CONFLICT_RESOLVED' | 'OPTIMAL' | string;
  details: string;
}

export interface CharacterEntity {
  id?: string;
  userId?: string;
  name: string;
  characterClass?: 'Guerrero' | 'Mago' | 'Paladín' | 'Clérigo' | 'Cazador' | 'Ladrón';
  level?: number;
  experience?: number;
  gold?: number;
  health?: { current: number; max: number };
  mana?: { current: number; max: number };
  energy?: { current: number; max: number };
  position?: { map: string; x: number; y: number };
  inventory?: Array<{ id: string; name: string; quantity: number; equipped: boolean }>;
}

export interface RealtimePacket {
  event: string;
  data: any;
  timestamp?: string;
}

export declare class SourceAOClient {
  constructor(options?: SourceAOConfig);

  readonly apiUrl: string;
  readonly apiKey: string;
  token: string;
  user: UserProfile | null;
  status: 'CONNECTED' | 'DISCONNECTED';

  readonly auth: {
    login(usernameOrEmail: string, password: string): Promise<AuthResponse>;
    register(userData: { username: string; email: string; password: string; displayName?: string; role?: string }): Promise<AuthResponse>;
    logout(): void;
    getProfile(): Promise<UserProfile>;
  };

  readonly sync: {
    push<T = any>(collection: string, items: T | T[], conflictResolution?: 'merge' | 'client_wins' | 'server_wins'): Promise<SyncPushResult<T>>;
    pull<T = any>(collection: string, sinceRevision?: number): Promise<SyncPullResult<T>>;
    snapshot<T = any>(collection: string): Promise<{ collection: string; count: number; latestRevision: number; data: T[] }>;
    status(): Promise<{ status: string; currentRevision: number; totalSyncRecords: number; collections: Record<string, number>; totalSyncEvents: number; lastSyncTimestamp: string }>;
    history(options?: { limit?: number; collection?: string }): Promise<{ ok: boolean; count: number; latestRevision: number; history: SyncHistoryEntry[] }>;
    exportCsvUrl(options?: { limit?: number; collection?: string }): string;
    watch(collection: string, intervalMs?: number, getDataFn?: () => any, onRemoteDataFn?: (items: any[]) => void): void;
    unwatch(): void;
  };

  readonly sourcing: {
    search(query: string, location?: string): Promise<any>;
    intelligence(query: string, location?: string, options?: { needed_by?: string; quantity?: string | number }): Promise<any>;
    mission(query: string, location?: string, options?: { needed_by?: string; quantity?: string | number }): Promise<any>;
    opportunities(): Promise<{ ok: boolean; count: number; results: any[]; opportunities: any[] }>;
    catalog(): Promise<any>;
    suppliers(): Promise<{ ok: boolean; suppliers: any[] }>;
    createRequest(payload: Record<string, any>): Promise<{ ok: boolean; request: any }>;
    listRequests(): Promise<{ ok: boolean; count: number; requests: any[] }>;
    trackRequest(id: string, token?: string): Promise<{ ok: boolean; request: any }>;
    updateStatus(id: string, status: string, options?: { note?: string; proposal?: Record<string, any> }): Promise<{ ok: boolean; request: any }>;
    submitForm(payload: Record<string, any>): Promise<{ ok: boolean; submission: any; rfq?: any }>;
    submitCommercialOrder(payload: { nome: string; empresa?: string; email?: string; telefone: string; area_servico: string; local: string; prazo?: string; descricao: string; consent: boolean }): Promise<{ ok: boolean; confirmed: boolean; reference: string; formReference: string; trackingPath: string; notice: string; submission: any; request: any }>;
    searchGrounding(query: string, location?: string, serviceArea?: string): Promise<{ ok: boolean; model: string; summary: string; sources: Array<{ title?: string; url: string }>; generatedAt: string }>;
    listForms(options?: { limit?: number; formType?: string }): Promise<{ ok: boolean; count: number; submissions: any[] }>;
    convertFormToRfq(id: string): Promise<{ ok: boolean; submission: any; rfq: any }>;
  };

  readonly github: {
    inspectPr(repo: string, pr?: number): Promise<{ ok: boolean; repo: string; pr: any; files: any[]; diagnostics: any[]; devApiBase: string }>;
  };

  readonly telemetry: {
    health(): Promise<any>;
    throughput(): Promise<{ ok: boolean; windowMinutes: number; lastUpdated: string; buckets: any[]; summary: any }>;
    simulateSpike(magnitude?: number): Promise<any>;
  };

  readonly realtime: {
    connect(options?: { channel?: string }): void;
    disconnect(): void;
    on(event: string, handler: (data: any) => void): () => void;
    off(event: string, handler: (data: any) => void): void;
    broadcast(message: string, payload?: any, channel?: string): Promise<{ success: boolean; deliveredToClients: number }>;
  };

  readonly game: {
    getWorldState(): Promise<any>;
    getCharacters(): Promise<{ characters: CharacterEntity[] }>;
    saveCharacter(character: CharacterEntity): Promise<{ success: boolean; character: CharacterEntity }>;
  };
}

export default SourceAOClient;
`;
