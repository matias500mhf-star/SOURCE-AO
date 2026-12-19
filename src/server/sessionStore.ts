export interface StoredSession {
  userId: string;
  expiresAt: number;
}

export interface SessionStore {
  get(key: string): Promise<StoredSession | undefined>;
  set(key: string, value: StoredSession, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
}

class MemorySessionStore implements SessionStore {
  private readonly values = new Map<string, StoredSession>();

  async get(key: string) {
    const value = this.values.get(key);
    if (!value || value.expiresAt <= Date.now()) {
      this.values.delete(key);
      return undefined;
    }
    return value;
  }

  async set(key: string, value: StoredSession) {
    this.values.set(key, value);
  }

  async delete(key: string) {
    this.values.delete(key);
  }
}

class UpstashSessionStore implements SessionStore {
  constructor(private readonly url: string, private readonly token: string) {}

  private async command<T>(parts: Array<string | number>): Promise<T> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(parts),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Session store request failed: HTTP ${response.status}`);
    const payload = await response.json() as { result?: T; error?: string };
    if (payload.error) throw new Error('Session store command failed.');
    return payload.result as T;
  }

  async get(key: string): Promise<StoredSession | undefined> {
    const result = await this.command<string | null>(['GET', key]);
    if (!result) return undefined;
    try {
      const value = JSON.parse(result) as StoredSession;
      if (!value.userId || !Number.isFinite(value.expiresAt) || value.expiresAt <= Date.now()) {
        await this.delete(key);
        return undefined;
      }
      return value;
    } catch {
      await this.delete(key);
      return undefined;
    }
  }

  async set(key: string, value: StoredSession, ttlSeconds: number): Promise<void> {
    await this.command<string>(['SET', key, JSON.stringify(value), 'EX', ttlSeconds]);
  }

  async delete(key: string): Promise<void> {
    await this.command<number>(['DEL', key]);
  }
}

export function createSessionStore(env: NodeJS.ProcessEnv = process.env): SessionStore {
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') throw new Error('Session store URL must use HTTPS.');
    return new UpstashSessionStore(url.endsWith('/') ? url.slice(0, -1) : url, token);
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('Persistent sessions are required in production. Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.');
  }
  return new MemorySessionStore();
}
