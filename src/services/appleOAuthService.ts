import crypto from 'crypto';

export interface AppleJwk {
  kty: string;
  kid: string;
  use?: string;
  alg?: string;
  n: string;
  e: string;
}

export interface VerifiedAppleClaims {
  sub: string;
  email: string;
  emailVerified: boolean;
}

interface JwksCacheEntry {
  keys: AppleJwk[];
  fetchedAtMs: number;
}

const APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys';
const JWKS_CACHE_TTL_MS = 60 * 60 * 1000;
let cachedAppleJwks: JwksCacheEntry | null = null;

async function fetchAppleJwks(forceRefresh = false): Promise<AppleJwk[]> {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedAppleJwks &&
    now - cachedAppleJwks.fetchedAtMs < JWKS_CACHE_TTL_MS
  ) {
    return cachedAppleJwks.keys;
  }

  const res = await fetch(APPLE_JWKS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Apple JWKS fetch failed with status ${res.status}`);
  }
  const parsed = (await res.json()) as { keys?: AppleJwk[] };
  const keys = Array.isArray(parsed.keys) ? parsed.keys : [];
  cachedAppleJwks = { keys, fetchedAtMs: now };
  return keys;
}

export async function verifyAppleIdentityToken(
  idToken: string,
  options?: {
    jwksOverride?: AppleJwk[];
    expectedAudience?: string;
  }
): Promise<VerifiedAppleClaims> {
  const parts = (idToken || '').trim().split('.');
  if (parts.length !== 3) {
    throw new Error('Token Apple inválido.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(
    Buffer.from(headerB64, 'base64url').toString('utf8')
  ) as { kid?: string; alg?: string };
  const claims = JSON.parse(
    Buffer.from(payloadB64, 'base64url').toString('utf8')
  ) as {
    iss?: string;
    aud?: string;
    exp?: number;
    sub?: string;
    email?: string;
    email_verified?: boolean | string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Cabeçalho do token Apple não suportado.');
  }

  if (claims.iss !== 'https://appleid.apple.com') {
    throw new Error('Emissor do token Apple inválido.');
  }

  const rawAudienceList =
    options?.expectedAudience ||
    process.env.APPLE_CLIENT_ID ||
    process.env.APPLE_SERVICE_ID ||
    '';
  const allowedAudiences = rawAudienceList
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (allowedAudiences.length > 0 && (!claims.aud || !allowedAudiences.includes(claims.aud))) {
    throw new Error('Audience do token Apple não corresponde ao aplicativo.');
  }

  if (!claims.exp || Date.now() >= claims.exp * 1000) {
    throw new Error('Token Apple expirado.');
  }

  if (!claims.sub || !claims.email) {
    throw new Error('Token Apple sem identificador ou e-mail.');
  }

  let keys = options?.jwksOverride || (await fetchAppleJwks(false));
  let matchedKey = keys.find((k) => k.kid === header.kid);
  if (!matchedKey && !options?.jwksOverride) {
    keys = await fetchAppleJwks(true);
    matchedKey = keys.find((k) => k.kid === header.kid);
  }
  if (!matchedKey) {
    throw new Error('Chave pública da Apple não encontrada para este token.');
  }

  const publicKey = crypto.createPublicKey({
    key: matchedKey as unknown as crypto.JsonWebKey,
    format: 'jwk',
  });
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = Buffer.from(signatureB64, 'base64url');
  const isValidSig = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
  if (!isValidSig) {
    throw new Error('Assinatura do token Apple inválida.');
  }

  const emailVerified =
    claims.email_verified === true || claims.email_verified === 'true';

  return {
    sub: claims.sub,
    email: claims.email.trim().toLowerCase(),
    emailVerified,
  };
}
