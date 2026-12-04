import type {
  AppDatabase,
  NotificationItem,
  NotificationPrefs,
  StaffUser,
} from '../domain/types';
import { APP_CONFIG } from '../config/env';
import {
  consumeGoogleRedirectResult,
  getActiveBearerToken,
  setInMemorySessionToken,
  signInWithGooglePopup,
  signOutFirebase,
} from '../lib/firebase';

let pending2faTokenInMemory: string | null = null;
const REFRESH_TOKEN_STORAGE_KEY = 'senhor_pao_refresh_token_v1';
let inFlightRefreshPromise: Promise<{
  ok: boolean;
  data?: RefreshSessionResponse;
  error?: string;
}> | null = null;

export interface RefreshSessionResponse {
  ok: true;
  kind: 'cliente' | 'staff';
  role?: 'cliente' | 'atendente' | 'gerente' | 'admin';
  accountId?: string;
  memberId?: string;
  profileCompleted?: boolean;
  accessToken: string;
  sessionToken: string;
  refreshToken: string;
  expiresAtIso: string;
  db: AppDatabase;
}

export function setPending2faToken(token: string | null): void {
  pending2faTokenInMemory = token;
}

export function getPending2faToken(): string | null {
  return pending2faTokenInMemory;
}

export function getStoredRefreshToken(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const val = window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function saveStoredRefreshToken(token: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (!token) {
      window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    } else {
      window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // ignore storage quota errors
  }
}

export interface CloudBootstrapResponse {
  authenticated: boolean;
  store: AppDatabase['store'];
  programRules: AppDatabase['programRules'];
  appConfig: AppDatabase['appConfig'];
  db?: AppDatabase;
  auth?: {
    source: 'firebase' | 'session';
    role: 'cliente' | 'atendente' | 'gerente' | 'admin';
    accountId?: string;
    memberId?: string;
    staffId?: string;
    email?: string;
  };
}

function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return APP_CONFIG.apiBaseUrl
    ? `${APP_CONFIG.apiBaseUrl}${normalizedPath}`
    : normalizedPath;
}

async function apiJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    bearerOverride?: string | null;
    skipRefreshRetry?: boolean;
  } = {}
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const executeAttempt = async (tokenOverride?: string | null) => {
    const token =
      tokenOverride !== undefined
        ? tokenOverride
        : options.bearerOverride !== undefined
          ? options.bearerOverride
          : await getActiveBearerToken();

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      APP_CONFIG.apiTimeoutMs
    );

    try {
      const response = await fetch(resolveApiUrl(path), {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
      const parsed = (await response.json().catch(() => ({}))) as T & {
        error?: string;
      };
      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          data: parsed,
          error: parsed?.error || `Erro HTTP ${response.status}`,
        };
      }
      return {
        ok: true,
        status: response.status,
        data: parsed,
      };
    } catch {
      return {
        ok: false,
        status: 0,
        error: 'Sem comunicação com o servidor no momento.',
      };
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const firstAttempt = await executeAttempt();
  if (
    !firstAttempt.ok &&
    firstAttempt.status === 401 &&
    options.bearerOverride === undefined &&
    !options.skipRefreshRetry &&
    getStoredRefreshToken()
  ) {
    const refreshed = await refreshSessionCloud();
    if (refreshed.ok && refreshed.data?.sessionToken) {
      return executeAttempt(refreshed.data.sessionToken);
    }
  }
  return firstAttempt;
}

export async function refreshSessionCloud(options?: { biometric?: boolean }) {
  const stored = getStoredRefreshToken();
  if (!stored) {
    return { ok: false, error: 'Sessão local não encontrada.' };
  }

  if (inFlightRefreshPromise) return inFlightRefreshPromise;

  const endpoint = options?.biometric
    ? '/api/v1/auth/biometric/verify'
    : '/api/v1/auth/refresh';

  inFlightRefreshPromise = (async () => {
    const res = await apiJson<RefreshSessionResponse>(endpoint, {
      method: 'POST',
      body: { refreshToken: stored },
      bearerOverride: null,
      skipRefreshRetry: true,
    });
    if (res.ok && res.data?.sessionToken) {
      setInMemorySessionToken(res.data.sessionToken);
      if (res.data.refreshToken) {
        saveStoredRefreshToken(res.data.refreshToken);
      }
      return { ok: true, data: res.data };
    }
    if (res.status === 401) {
      setInMemorySessionToken(null);
      saveStoredRefreshToken(null);
    }
    return { ok: false, error: res.error };
  })().finally(() => {
    inFlightRefreshPromise = null;
  });

  return inFlightRefreshPromise;
}

export async function verifyBiometricSessionCloud() {
  return refreshSessionCloud({ biometric: true });
}

export async function fetchCloudBootstrap() {
  return apiJson<CloudBootstrapResponse>('/api/v1/bootstrap');
}

export async function fetchCloudState() {
  return apiJson<{ ok: true; db: AppDatabase }>('/api/v1/state', {
    method: 'GET',
  });
}

export interface UnifiedLoginCloudResponse {
  ok: true;
  kind?: 'cliente' | 'staff';
  role?: 'cliente' | 'atendente' | 'gerente' | 'admin';
  accountId?: string;
  memberId?: string;
  profileCompleted?: boolean;
  requires2fa?: boolean;
  needsEnrollment?: boolean;
  pending2faToken?: string;
  maskedEmail?: string;
  staff?: StaffUser;
  sessionToken?: string;
  refreshToken?: string;
  db?: AppDatabase;
  lockedUntilIso?: string | null;
  requiresEmailVerification?: boolean;
  email?: string;
  emailMasked?: string;
  delivered?: boolean;
  devPreviewCode?: string;
}

export async function loginClientCloud(identifier: string, password: string) {
  const res = await apiJson<UnifiedLoginCloudResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: { identifier, password },
    bearerOverride: null,
    skipRefreshRetry: true,
  });

  if (res.ok && res.data?.sessionToken && !res.data.requires2fa) {
    setInMemorySessionToken(res.data.sessionToken);
    if (res.data.refreshToken) {
      saveStoredRefreshToken(res.data.refreshToken);
    }
  }
  if (res.ok && res.data?.requires2fa && res.data.pending2faToken) {
    setPending2faToken(res.data.pending2faToken);
  }
  return res;
}

export async function registerClientCloud(payload: {
  nome: string;
  cpf: string;
  dataNascimento: string;
  telefone: string;
  email: string;
  senha: string;
  aceitouTermos: boolean;
  codigoIndicacao?: string;
}) {
  return apiJson<{
    ok: true;
    requiresEmailVerification: boolean;
    accountId: string;
    memberId: string;
    emailMasked: string;
    delivered: boolean;
    devPreviewCode?: string;
  }>('/api/v1/auth/register', {
    method: 'POST',
    body: payload,
    bearerOverride: null,
  });
}

export async function verifyEmailCloud(accountId: string, code: string) {
  const res = await apiJson<{
    ok: true;
    accountId: string;
    memberId?: string;
    profileCompleted?: boolean;
    sessionToken: string;
    refreshToken?: string;
    db: AppDatabase;
  }>('/api/v1/auth/verify-email', {
    method: 'POST',
    body: { accountId, code },
    bearerOverride: null,
    skipRefreshRetry: true,
  });

  if (res.ok && res.data?.sessionToken) {
    setInMemorySessionToken(res.data.sessionToken);
    if (res.data.refreshToken) {
      saveStoredRefreshToken(res.data.refreshToken);
    }
  }
  return res;
}

export async function resendEmailVerificationCloud(accountId: string) {
  return apiJson<{
    ok: true;
    maskedEmail: string;
    delivered: boolean;
    devPreviewCode?: string;
  }>('/api/v1/auth/verify-email/resend', {
    method: 'POST',
    body: { accountId },
    bearerOverride: null,
  });
}

export async function changePendingEmailCloud(accountId: string, newEmail: string) {
  return apiJson<{
    ok: true;
    email: string;
    maskedEmail: string;
    delivered: boolean;
    devPreviewCode?: string;
  }>('/api/v1/auth/verify-email/change', {
    method: 'POST',
    body: { accountId, newEmail },
    bearerOverride: null,
  });
}

export async function requestPasswordResetCloud(identifier: string) {
  return apiJson<{
    ok: true;
    maskedEmail: string;
    sent: boolean;
    devPreviewCode?: string;
  }>('/api/v1/auth/password/forgot', {
    method: 'POST',
    body: { identifier },
    bearerOverride: null,
  });
}

export async function confirmPasswordResetCloud(payload: {
  identifier: string;
  code: string;
  newPassword: string;
}) {
  return apiJson<{ ok: true; email: string }>('/api/v1/auth/password/reset', {
    method: 'POST',
    body: payload,
    bearerOverride: null,
  });
}

export interface GoogleLoginCloudResponse {
  ok: true;
  redirected?: boolean;
  kind?: 'cliente' | 'staff';
  role?: 'cliente' | 'atendente' | 'gerente' | 'admin';
  requires2fa?: boolean;
  needsEnrollment?: boolean;
  pending2faToken?: string;
  maskedEmail?: string;
  requiresProfileCompletion?: boolean;
  sessionToken?: string;
  refreshToken?: string;
  user: { uid: string; email: string; role: string; displayName?: string | null };
  accountId?: string;
  memberId?: string;
  profileDraft?: {
    nome: string;
    email: string;
    telefone: string;
    dataNascimento: string;
  };
  db?: AppDatabase;
}

async function exchangeFirebaseTokenWithBackend(idToken: string) {
  const res = await apiJson<GoogleLoginCloudResponse>('/api/v1/auth/google', {
    method: 'POST',
    bearerOverride: idToken,
    skipRefreshRetry: true,
  });

  if (res.ok && res.data) {
    if (res.data.requires2fa && res.data.pending2faToken) {
      setPending2faToken(res.data.pending2faToken);
      setInMemorySessionToken(null);
    } else if (res.data.sessionToken) {
      setInMemorySessionToken(res.data.sessionToken);
      if (res.data.refreshToken) {
        saveStoredRefreshToken(res.data.refreshToken);
      }
    }
  }
  return res;
}

export async function loginWithAppleCloud(idToken: string, fullName?: string) {
  const res = await apiJson<GoogleLoginCloudResponse>('/api/v1/auth/oauth/apple', {
    method: 'POST',
    body: { idToken, fullName },
    bearerOverride: null,
    skipRefreshRetry: true,
  });

  if (res.ok && res.data) {
    if (res.data.requires2fa && res.data.pending2faToken) {
      setPending2faToken(res.data.pending2faToken);
      setInMemorySessionToken(null);
    } else if (res.data.sessionToken) {
      setInMemorySessionToken(res.data.sessionToken);
      if (res.data.refreshToken) {
        saveStoredRefreshToken(res.data.refreshToken);
      }
    }
  }
  return res;
}

export async function loginWithGoogleCloud() {
  const signInRes = await signInWithGooglePopup();
  if (signInRes.redirected) {
    return {
      ok: true,
      status: 200,
      data: { ok: true, redirected: true } as GoogleLoginCloudResponse,
    };
  }
  return exchangeFirebaseTokenWithBackend(signInRes.idToken);
}

export async function checkGoogleRedirectCloud() {
  const redirectRes = await consumeGoogleRedirectResult();
  if (!redirectRes) return null;
  return exchangeFirebaseTokenWithBackend(redirectRes.idToken);
}

export async function completeGoogleProfileCloud(payload: {
  nome: string;
  cpf: string;
  dataNascimento: string;
  telefone: string;
  aceitouTermos: boolean;
  codigoIndicacao?: string;
}) {
  return apiJson<{
    ok: true;
    accountId: string;
    memberId?: string;
    db: AppDatabase;
  }>('/api/v1/auth/google/complete-profile', {
    method: 'POST',
    body: payload,
  });
}

export async function loginStaffCloud(login: string, password: string) {
  const res = await apiJson<{
    ok: true;
    requires2fa?: boolean;
    needsEnrollment?: boolean;
    pending2faToken?: string;
    maskedEmail?: string;
    staff: StaffUser;
    sessionToken?: string;
    refreshToken?: string;
    db?: AppDatabase;
  }>('/api/v1/auth/staff-login', {
    method: 'POST',
    body: { login, password },
    bearerOverride: null,
    skipRefreshRetry: true,
  });

  if (res.ok && res.data) {
    if (res.data.requires2fa && res.data.pending2faToken) {
      setPending2faToken(res.data.pending2faToken);
      setInMemorySessionToken(null);
    } else if (res.data.sessionToken) {
      setInMemorySessionToken(res.data.sessionToken);
      if (res.data.refreshToken) {
        saveStoredRefreshToken(res.data.refreshToken);
      }
    }
  }
  return res;
}

export async function setupAdmin2faCloud(pendingTokenOverride?: string) {
  return apiJson<{
    ok: true;
    alreadyEnabled: boolean;
    secret: string;
    otpauthUri: string;
    maskedEmail: string;
  }>('/api/v1/admin/2fa/setup', {
    method: 'POST',
    bearerOverride: pendingTokenOverride ?? pending2faTokenInMemory,
  });
}

export async function sendAdmin2faEmailCodeCloud(pendingTokenOverride?: string) {
  return apiJson<{
    ok: true;
    maskedEmail: string;
    delivered: boolean;
    devPreviewCode?: string;
  }>('/api/v1/admin/2fa/send-email-code', {
    method: 'POST',
    bearerOverride: pendingTokenOverride ?? pending2faTokenInMemory,
  });
}

export async function verifyAdmin2faCloud(
  params: { code: string; method: 'totp' | 'email' | 'recovery' },
  pendingTokenOverride?: string
) {
  const res = await apiJson<{
    ok: true;
    sessionToken: string;
    refreshToken?: string;
    staff: StaffUser;
    recoveryCodes?: string[];
    db: AppDatabase;
  }>('/api/v1/admin/2fa/verify', {
    method: 'POST',
    body: params,
    bearerOverride: pendingTokenOverride ?? pending2faTokenInMemory,
    skipRefreshRetry: true,
  });

  if (res.ok && res.data?.sessionToken) {
    setPending2faToken(null);
    setInMemorySessionToken(res.data.sessionToken);
    if (res.data.refreshToken) {
      saveStoredRefreshToken(res.data.refreshToken);
    }
  }
  return res;
}

export async function syncStateToCloud(nextDb: AppDatabase) {
  const token = await getActiveBearerToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Not authenticated' };
  }
  return apiJson<{ ok: true; db: AppDatabase }>('/api/v1/state', {
    method: 'PUT',
    body: { db: nextDb },
  });
}

export async function resetDemoCloud() {
  return apiJson<{ ok: true; db: AppDatabase }>('/api/v1/reset-demo', {
    method: 'POST',
  });
}

export async function logoutCloud() {
  const stored = getStoredRefreshToken();
  pending2faTokenInMemory = null;
  saveStoredRefreshToken(null);
  if (stored) {
    void apiJson<{ ok: true }>('/api/v1/auth/logout', {
      method: 'POST',
      body: { refreshToken: stored },
      bearerOverride: null,
      skipRefreshRetry: true,
    });
  }
  await signOutFirebase();
}

export async function updateClientProfileCloud(payload: {
  nome?: string;
  telefone?: string;
  notificacoes?: Partial<NotificationPrefs>;
}) {
  return apiJson<{ ok: true; db: AppDatabase }>('/api/v1/me/profile', {
    method: 'PATCH',
    body: payload,
  });
}

export async function updateClientAvatarCloud(avatarUrl: string) {
  return apiJson<{ ok: true; avatarUrl: string | null }>('/api/v1/me/avatar', {
    method: 'POST',
    body: { avatarUrl },
  });
}

export async function changeClientPasswordCloud(
  currentPassword: string,
  newPassword: string
) {
  return apiJson<{ ok: true }>('/api/v1/me/password', {
    method: 'POST',
    body: { currentPassword, newPassword },
  });
}

export async function updateClientBiometricsCloud(enabled: boolean) {
  return apiJson<{ ok: true; biometriaAtiva: boolean }>(
    '/api/v1/me/security/biometrics',
    {
      method: 'PATCH',
      body: { enabled },
    }
  );
}

export async function revokeClientDeviceCloud(deviceId: string) {
  return apiJson<{ ok: true; devices: AppDatabase['accounts'][number]['dispositivos'] }>(
    `/api/v1/me/security/devices/${encodeURIComponent(deviceId)}`,
    { method: 'DELETE' }
  );
}

export async function exportClientLgpdCloud() {
  return apiJson<{ ok: true; exportData: Record<string, unknown> }>(
    '/api/v1/me/lgpd/export',
    { method: 'GET' }
  );
}

export async function deleteClientAccountLgpdCloud() {
  const res = await apiJson<{ ok: true }>('/api/v1/me/lgpd/delete', {
    method: 'POST',
  });
  if (res.ok) {
    saveStoredRefreshToken(null);
    setInMemorySessionToken(null);
  }
  return res;
}

export async function fetchNotificationsCloud() {
  return apiJson<{ ok: true; notifications: NotificationItem[] }>(
    '/api/v1/me/notifications',
    { method: 'GET' }
  );
}

export async function markNotificationReadCloud(notificationId: string) {
  return apiJson<{ ok: true }>(
    `/api/v1/me/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'POST' }
  );
}

export async function markAllNotificationsReadCloud() {
  return apiJson<{ ok: true }>('/api/v1/me/notifications/read-all', {
    method: 'POST',
  });
}

export function subscribeNotificationStream(
  onNotification: (notif: NotificationItem) => void
): () => void {
  const controller = new AbortController();
  let stopped = false;

  const connect = async () => {
    let retryDelayMs = 2000;
    while (!stopped && !controller.signal.aborted) {
      try {
        const token = await getActiveBearerToken();
        if (!token) return;

        const response = await fetch(resolveApiUrl('/api/v1/me/notifications/stream'), {
          method: 'GET',
          headers: {
            Accept: 'text/event-stream',
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          throw new Error(`SSE status ${response.status}`);
        }

        retryDelayMs = 2000;
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (!stopped && !controller.signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(':')) continue;
            const lines = frame.split('\n');
            let eventName = 'message';
            const dataLines: string[] = [];
            for (const line of lines) {
              if (line.startsWith('event:')) {
                eventName = line.slice('event:'.length).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice('data:'.length).trim());
              }
            }
            if (eventName === 'notification' && dataLines.length > 0) {
              try {
                const parsed = JSON.parse(dataLines.join('\n')) as NotificationItem;
                onNotification(parsed);
              } catch {
                // ignore malformed SSE event payload
              }
            }
          }
        }
      } catch {
        if (stopped || controller.signal.aborted) return;
        await new Promise((r) => window.setTimeout(r, retryDelayMs));
        retryDelayMs = Math.min(retryDelayMs * 2, 30_000);
      }
    }
  };

  void connect();

  return () => {
    stopped = true;
    controller.abort();
  };
}

export async function submitPublicDeletionRequestCloud(payload: {
  email: string;
  reason?: string;
}) {
  return apiJson<{ ok: true; protocol: string }>(
    '/api/v1/public/deletion-request',
    {
      method: 'POST',
      body: payload,
      bearerOverride: null,
    }
  );
}

export async function registerPushTokenCloud(
  token: string,
  platform: 'android' | 'ios' | 'web'
) {
  return apiJson<{ ok: true }>('/api/v1/push/register', {
    method: 'POST',
    body: { token, platform },
  });
}

export async function unregisterPushTokenCloud(token: string) {
  return apiJson<{ ok: true }>('/api/v1/push/unregister', {
    method: 'DELETE',
    body: { token },
  });
}

export async function sendAdminPushCloud(payload: {
  title: string;
  message: string;
  category?: 'pontos' | 'resgate' | 'validade' | 'bonus' | 'sistema';
  targetAccountId?: string;
}) {
  return apiJson<{
    ok: true;
    recipientsCount: number;
    push: {
      attempted: number;
      sent: number;
      failed: number;
      invalidTokensRemoved: number;
      skippedReason?: string;
    };
    db: AppDatabase;
  }>('/api/v1/admin/push/send', {
    method: 'POST',
    body: payload,
  });
}


