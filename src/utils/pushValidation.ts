import type { NotificationItem, NotificationPrefs } from '../domain/types.ts';

export type PushPlatform = 'android' | 'ios' | 'web';

export const ANDROID_PUSH_CHANNEL = {
  id: 'senhor_pao_geral',
  name: 'Senhor Pão PAY',
  description: 'Avisos de Pontos Pão, resgates, vencimentos e campanhas da padaria.',
  importance: 4 as const,
  visibility: 1 as const,
  sound: 'default',
  vibration: true,
};

export function isValidPushToken(token: unknown): token is string {
  if (typeof token !== 'string') return false;
  const trimmed = token.trim();
  if (trimmed.length < 20 || trimmed.length > 4096) return false;
  return !/[\s\u0000-\u001F\u007F]/.test(trimmed);
}

export function normalizePushPlatform(raw: unknown): PushPlatform {
  if (typeof raw !== 'string') return 'android';
  const lowered = raw.trim().toLowerCase();
  if (lowered === 'ios') return 'ios';
  if (lowered === 'web') return 'web';
  return 'android';
}

export function isNotificationAllowedByPrefs(
  category: NotificationItem['category'] | string,
  prefs?: NotificationPrefs | null
): boolean {
  if (!prefs) return true;
  if (category === 'pontos' || category === 'resgate') {
    return Boolean(prefs.pontosAcumulados);
  }
  if (category === 'bonus' || category === 'campanha' || category === 'aniversario') {
    return Boolean(prefs.campanhas);
  }
  if (category === 'validade' || category === 'vencimento') {
    return Boolean(prefs.lembreteValidade);
  }
  return true;
}
