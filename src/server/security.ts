import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const PASSWORD_KEY_BYTES = 64;
const DUMMY_SALT = Buffer.alloc(32, 7);
const DUMMY_HASH = Buffer.alloc(PASSWORD_KEY_BYTES, 0);

export function hashPassword(password: string): string {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    throw new Error('Password must contain between 12 and 256 characters.');
  }
  const salt = randomBytes(32);
  const derived = scryptSync(password, salt, PASSWORD_KEY_BYTES);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, encoded: string): boolean {
  const parts = typeof encoded === 'string' ? encoded.split('$') : [];
  const salt = parts.length === 3 && parts[0] === 'scrypt' && /^[a-f0-9]{64}$/i.test(parts[1])
    ? Buffer.from(parts[1], 'hex')
    : DUMMY_SALT;
  const expected = parts.length === 3 && parts[0] === 'scrypt' && /^[a-f0-9]{128}$/i.test(parts[2])
    ? Buffer.from(parts[2], 'hex')
    : DUMMY_HASH;
  const candidate = scryptSync(typeof password === 'string' ? password.slice(0, 256) : '', salt, PASSWORD_KEY_BYTES);
  const matches = timingSafeEqual(candidate, expected);
  return parts.length === 3 && parts[0] === 'scrypt' && matches;
}

export function createSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    if (key !== name) continue;
    const value = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function constantTimeEqual(left: string, right: string): boolean {
  const leftDigest = createHash('sha256').update(left || '', 'utf8').digest();
  const rightDigest = createHash('sha256').update(right || '', 'utf8').digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

export function isAllowedOrigin(origin: string, allowedOrigins: string[]): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin || !['https:', 'http:'].includes(parsed.protocol)) return false;
    return allowedOrigins.includes(parsed.origin);
  } catch {
    return false;
  }
}
