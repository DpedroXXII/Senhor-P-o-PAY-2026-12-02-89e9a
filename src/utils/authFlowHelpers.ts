import { normalizeDigits } from '../domain/loyaltyDomain';

export const SESSION_STORAGE_KEY = 'senhor_pao_session_v1';

export interface PersistedSession {
  accountId: string;
  memberId: string;
}

export interface SplashStage {
  label: string;
  sublabel: string;
}

export function getKnobAngleDeg(progress: number): number {
  const clamped = Math.max(0, Math.min(100, progress));
  // 270° rotary oven sweep: -135° (bottom-left OFF/0°) clockwise to +135° (bottom-right 220°)
  return -135 + (clamped / 100) * 270;
}

export function getOvenTemperature(progress: number): number {
  const clamped = Math.max(0, Math.min(100, progress));
  return Math.round(25 + (clamped / 100) * 195);
}

export function getSplashStage(progress: number): SplashStage {
  const clamped = Math.max(0, Math.min(100, progress));
  if (clamped < 36) {
    return {
      label: 'Ligando o forno...',
      sublabel: 'Preparando sua experiência no Clube',
    };
  }
  if (clamped < 78) {
    return {
      label: 'Aquecendo a fornada...',
      sublabel: 'Carregando pontos e cupons da padaria',
    };
  }
  return {
    label: 'Fornada pronta!',
    sublabel: 'Bem-vindo à Padaria Senhor Pão',
  };
}

export function formatBirthMask(raw: string): string {
  const d = normalizeDigits(raw).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

export function parseBirthMaskToYmd(masked: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(masked.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900) return null;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(
    day
  ).padStart(2, '0')}`;
}

export function evaluatePasswordStrength(password: string): {
  level: 0 | 1 | 2 | 3;
  label: string;
} {
  if (!password.length) {
    return { level: 0, label: 'Mín. 6 caracteres' };
  }
  if (password.length < 6) {
    return { level: 1, label: 'Curta (mín. 6)' };
  }
  const hasUpperOrSymbol = /[A-Z!@#$%^&*(),.?":{}|<>]/.test(password);
  const hasNumber = /\d/.test(password);
  if (password.length >= 8 && (hasNumber || hasUpperOrSymbol)) {
    return { level: 3, label: 'Forte' };
  }
  if (password.length >= 8) {
    return { level: 3, label: 'Forte (8+)' };
  }
  return { level: 2, label: 'Boa (6+)' };
}

export function readPersistedSession(
  storage?: Pick<Storage, 'getItem'>
): PersistedSession | null {
  try {
    const target =
      storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!target) return null;
    const raw = target.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    if (
      typeof parsed.accountId === 'string' &&
      parsed.accountId.trim() &&
      typeof parsed.memberId === 'string' &&
      parsed.memberId.trim()
    ) {
      return { accountId: parsed.accountId, memberId: parsed.memberId };
    }
    return null;
  } catch {
    return null;
  }
}

export function writePersistedSession(
  session: PersistedSession | null,
  storage?: Pick<Storage, 'setItem' | 'removeItem'>
): void {
  try {
    const target =
      storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!target) return;
    if (!session) {
      target.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    target.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}
