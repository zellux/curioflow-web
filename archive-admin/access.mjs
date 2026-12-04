import { createPublicKey, verify } from 'node:crypto';

export function accessVerifier({ issuer, audience, email, request = fetch, clock = Date.now }) {
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer || '') || !audience || !email) {
    throw new Error('Cloudflare Access configuration is incomplete');
  }
  let cache;
  let expires = 0;
  let pending;
  async function keys() {
    if (cache && clock() < expires) return cache;
    pending ??= (async () => {
      const response = await request(`${issuer}/cdn-cgi/access/certs`, { redirect: 'error', signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error('Key lookup failed');
      const data = await response.json();
      if (!Array.isArray(data.keys)) throw new Error('Key lookup failed');
      cache = new Map(data.keys.filter(key => key.kty === 'RSA' && (!key.alg || key.alg === 'RS256')).map(key => [key.kid, createPublicKey({ key, format: 'jwk' })]));
      return cache;
    })().finally(() => { pending = undefined; });
    return pending;
  }
  return async (assertion) => {
    try {
      if (typeof assertion !== 'string' || assertion.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(assertion)) return false;
      const [header, payload, signature] = assertion.split('.');
      const decode = part => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
      const { alg, kid } = decode(header);
      const claims = decode(payload);
      const now = clock() / 1000;
      const audiences = Array.isArray(claims.aud) ? claims.aud : typeof claims.aud === 'string' ? [claims.aud] : [];
      if (alg !== 'RS256' || typeof kid !== 'string' || claims.iss !== issuer || claims.type !== 'app' || !audiences.includes(audience) ||
          !Number.isFinite(claims.exp) || claims.exp <= now || (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now)) ||
          typeof claims.email !== 'string' || claims.email.toLowerCase() !== email.toLowerCase()) return false;
      const key = (await keys()).get(kid);
      return Boolean(key && verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), key, Buffer.from(signature, 'base64url')));
    } catch { return false; }
  };
}
