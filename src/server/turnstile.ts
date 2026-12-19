export type TurnstileVerifier = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export async function verifyTurnstileToken(
  token: string,
  remoteIp?: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchFn: TurnstileVerifier = fetch,
): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret || !token.trim()) return false;

  const body = new URLSearchParams({ secret, response: token.trim() });
  if (remoteIp) body.set('remoteip', remoteIp);

  try {
    const response = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const result = await response.json() as { success?: boolean; hostname?: string };
    const allowedHosts = new Set([
      'comercialhmatiasps.com',
      'www.comercialhmatiasps.com',
      ...(env.TURNSTILE_ALLOWED_HOSTNAMES || '')
        .split(',')
        .map((host) => host.trim().toLowerCase())
        .filter(Boolean),
    ]);
    return result.success === true && allowedHosts.has(String(result.hostname || '').toLowerCase());
  } catch {
    return false;
  }
}
