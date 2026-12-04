import crypto from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;

export function encodeBase32(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(base32Raw: string): Buffer {
  const clean = base32Raw.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(numBytes = 20): string {
  return encodeBase32(crypto.randomBytes(numBytes));
}

export function buildOtpAuthUri(params: {
  issuer?: string;
  accountName: string;
  secret: string;
}): string {
  const issuer = params.issuer || 'Senhor Pao PAY';
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(params.accountName)}`;
  return `otpauth://totp/${label}?secret=${encodeURIComponent(
    params.secret
  )}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_SECONDS}`;
}

export function generateTotpToken(
  secret: string,
  timeMs: number = Date.now(),
  stepOffset = 0
): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(timeMs / 1000 / TOTP_STEP_SECONDS) + stepOffset;
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigInt64BE(BigInt(counter), 0);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const mod = 10 ** TOTP_DIGITS;
  return String(codeInt % mod).padStart(TOTP_DIGITS, '0');
}

export function verifyTotpToken(
  secret: string,
  candidateRaw: string,
  timeMs: number = Date.now(),
  windowSteps = 1
): boolean {
  const candidate = candidateRaw.replace(/\D/g, '');
  if (!secret || candidate.length !== TOTP_DIGITS) {
    return false;
  }

  for (let offset = -windowSteps; offset <= windowSteps; offset += 1) {
    const expected = generateTotpToken(secret, timeMs, offset);
    const a = Buffer.from(candidate, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

export function hashOtpValue(value: string): string {
  const pepper = process.env.SESSION_SECRET?.trim() || 'senhor-pao-otp-pepper';
  return crypto
    .createHmac('sha256', pepper)
    .update(value.trim().toUpperCase())
    .digest('hex');
}

export function verifyHashedOtpValue(candidate: string, expectedHash: string): boolean {
  if (!candidate || !expectedHash) return false;
  const actualHash = hashOtpValue(candidate);
  const a = Buffer.from(actualHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function generateRecoveryCodes(count = 6): {
  plainCodes: string[];
  hashedCodes: string[];
} {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const partA = crypto.randomBytes(2).toString('hex').toUpperCase();
    const partB = crypto.randomBytes(2).toString('hex').toUpperCase();
    const code = `${partA}-${partB}`;
    plainCodes.push(code);
    hashedCodes.push(hashOtpValue(code));
  }
  return { plainCodes, hashedCodes };
}
