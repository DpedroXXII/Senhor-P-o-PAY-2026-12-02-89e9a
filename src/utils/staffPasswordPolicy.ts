export interface StaffPasswordChecks {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
  noSpaces: boolean;
}

export interface StaffPasswordValidation {
  valid: boolean;
  checks: StaffPasswordChecks;
  error?: string;
}

const SYMBOL_REGEX = /[^A-Za-z0-9\s]/;

export function validateStrongStaffPassword(
  password: string
): StaffPasswordValidation {
  const value = password || '';
  const checks: StaffPasswordChecks = {
    minLength: value.length >= 8,
    hasUpper: /[A-Z]/.test(value),
    hasLower: /[a-z]/.test(value),
    hasNumber: /[0-9]/.test(value),
    hasSymbol: SYMBOL_REGEX.test(value),
    noSpaces: !/\s/.test(value),
  };

  if (!checks.noSpaces) {
    return {
      valid: false,
      checks,
      error: 'A senha não pode conter espaços em branco.',
    };
  }

  if (
    !checks.minLength ||
    !checks.hasUpper ||
    !checks.hasLower ||
    !checks.hasNumber ||
    !checks.hasSymbol
  ) {
    return {
      valid: false,
      checks,
      error:
        'A senha forte exige no mínimo 8 caracteres com letra maiúscula, minúscula, número e símbolo (ex: $ @ # !).',
    };
  }

  return { valid: true, checks };
}

function randomInt(maxExclusive: number): number {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    cryptoApi.getRandomValues(buf);
    return buf[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function generateStrongStaffPassword(length = 12): string {
  const targetLen = Math.max(10, Math.min(24, Math.trunc(length)));
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '$@#%&*!?';
  const all = upper + lower + digits + symbols;

  const chars: string[] = [
    upper[randomInt(upper.length)],
    lower[randomInt(lower.length)],
    digits[randomInt(digits.length)],
    symbols[randomInt(symbols.length)],
  ];

  while (chars.length < targetLen) {
    chars.push(all[randomInt(all.length)]);
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}
