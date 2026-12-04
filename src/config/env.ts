export type DataMode = 'local' | 'api';
export type AppEnvName = 'development' | 'staging' | 'production';

export interface AppRuntimeConfig {
  appEnv: AppEnvName;
  isProduction: boolean;
  showDemoHelpers: boolean;
  dataMode: DataMode;
  apiBaseUrl: string;
  apiTimeoutMs: number;
  googleOAuthClientId: string;
  appleServiceId: string;
}

function readEnv(key: string): string {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
  const raw = metaEnv?.[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

export function normalizeBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

export function resolveRuntimeConfig(): AppRuntimeConfig {
  const apiBaseUrl = normalizeBaseUrl(readEnv('VITE_API_BASE_URL'));
  const explicitMode = readEnv('VITE_DATA_MODE').toLowerCase();

  const dataMode: DataMode =
    explicitMode === 'api' || (explicitMode !== 'local' && apiBaseUrl.length > 0)
      ? 'api'
      : 'local';

  const rawAppEnv = readEnv('VITE_APP_ENV').toLowerCase();
  const appEnv: AppEnvName =
    rawAppEnv === 'production' || rawAppEnv === 'staging' ? rawAppEnv : 'development';

  const isProduction = appEnv === 'production';

  const parsedTimeout = Number(readEnv('VITE_API_TIMEOUT_MS'));
  const apiTimeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout >= 1000 ? parsedTimeout : 15000;

  return {
    appEnv,
    isProduction,
    showDemoHelpers: !isProduction,
    dataMode,
    apiBaseUrl,
    apiTimeoutMs,
    googleOAuthClientId: readEnv('VITE_GOOGLE_CLIENT_ID'),
    appleServiceId: readEnv('VITE_APPLE_SERVICE_ID'),
  };
}

export const APP_CONFIG: AppRuntimeConfig = resolveRuntimeConfig();
