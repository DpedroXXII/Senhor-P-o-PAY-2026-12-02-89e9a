export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAtIso?: string;
}

export interface TokenStorage {
  getTokens: () => AuthTokens | null;
  setTokens: (tokens: AuthTokens | null) => void;
}

export interface ApiErrorPayload {
  code?: string;
  message?: string;
  details?: Record<string, unknown>;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: Record<string, unknown>;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
  }
}

export interface ApiRequestOptions<TBody = unknown> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: TBody;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  skipAuth?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface CreateApiClientOptions {
  baseUrl: string;
  timeoutMs?: number;
  tokenStorage?: TokenStorage;
  fetchImpl?: typeof fetch;
  onRefreshToken?: (refreshToken: string) => Promise<AuthTokens | null>;
  onUnauthorized?: () => void;
}

const DEFAULT_TOKEN_KEY = 'senhor_pao_auth_tokens_v1';

export function createBrowserTokenStorage(
  storageKey = DEFAULT_TOKEN_KEY
): TokenStorage {
  return {
    getTokens() {
      try {
        if (typeof window === 'undefined') return null;
        const raw = window.localStorage.getItem(storageKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<AuthTokens>;
        if (typeof parsed.accessToken === 'string' && parsed.accessToken.trim()) {
          return {
            accessToken: parsed.accessToken,
            refreshToken:
              typeof parsed.refreshToken === 'string' ? parsed.refreshToken : undefined,
            expiresAtIso:
              typeof parsed.expiresAtIso === 'string' ? parsed.expiresAtIso : undefined,
          };
        }
        return null;
      } catch {
        return null;
      }
    },
    setTokens(tokens) {
      try {
        if (typeof window === 'undefined') return;
        if (!tokens) {
          window.localStorage.removeItem(storageKey);
          return;
        }
        window.localStorage.setItem(storageKey, JSON.stringify(tokens));
      } catch {
        // ignore storage restrictions
      }
    },
  };
}

export function buildUrl(
  baseUrl: string,
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  let url = `${cleanBase}${cleanPath}`;

  if (query) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        params.set(key, String(value));
      }
    }
    const qs = params.toString();
    if (qs) {
      url += `${url.includes('?') ? '&' : '?'}${qs}`;
    }
  }

  return url;
}

export function createApiClient(options: CreateApiClientOptions) {
  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const defaultTimeoutMs = options.timeoutMs ?? 15000;
  const tokenStorage = options.tokenStorage ?? createBrowserTokenStorage();

  let refreshPromise: Promise<AuthTokens | null> | null = null;

  async function tryRefreshSession(): Promise<AuthTokens | null> {
    if (!options.onRefreshToken) return null;
    const current = tokenStorage.getTokens();
    if (!current?.refreshToken) return null;

    if (!refreshPromise) {
      refreshPromise = options
        .onRefreshToken(current.refreshToken)
        .then((next) => {
          tokenStorage.setTokens(next);
          return next;
        })
        .catch(() => {
          tokenStorage.setTokens(null);
          return null;
        })
        .finally(() => {
          refreshPromise = null;
        });
    }

    return refreshPromise;
  }

  async function executeRequest<TResponse, TBody = unknown>(
    path: string,
    reqOptions: ApiRequestOptions<TBody> = {},
    isRetryAfterRefresh = false
  ): Promise<TResponse> {
    const method = reqOptions.method ?? 'GET';
    const url = buildUrl(options.baseUrl, path, reqOptions.query);

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(reqOptions.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(reqOptions.idempotencyKey
        ? { 'Idempotency-Key': reqOptions.idempotencyKey }
        : {}),
      ...(reqOptions.headers ?? {}),
    };

    if (!reqOptions.skipAuth) {
      const tokens = tokenStorage.getTokens();
      if (tokens?.accessToken) {
        headers.Authorization = `Bearer ${tokens.accessToken}`;
      }
    }

    const controller = new AbortController();
    const timeoutMs = reqOptions.timeoutMs ?? defaultTimeoutMs;
    const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);

    const onExternalAbort = () => controller.abort();
    reqOptions.signal?.addEventListener('abort', onExternalAbort, { once: true });

    let response: Response;
    try {
      response = await fetchFn(url, {
        method,
        headers,
        body: reqOptions.body !== undefined ? JSON.stringify(reqOptions.body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new ApiClientError({
        status: 0,
        code: isAbort ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
        message: isAbort
          ? 'Tempo limite da requisição excedido. Tente novamente.'
          : 'Não foi possível conectar ao servidor. Verifique sua conexão.',
      });
    } finally {
      globalThis.clearTimeout(timeoutId);
      reqOptions.signal?.removeEventListener('abort', onExternalAbort);
    }

    if (response.status === 401 && !reqOptions.skipAuth && !isRetryAfterRefresh) {
      const refreshed = await tryRefreshSession();
      if (refreshed?.accessToken) {
        return executeRequest<TResponse, TBody>(path, reqOptions, true);
      }
      tokenStorage.setTokens(null);
      options.onUnauthorized?.();
    }

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const parsedBody =
      response.status === 204
        ? undefined
        : isJson
          ? ((await response.json().catch(() => undefined)) as unknown)
          : await response.text().catch(() => '');

    if (!response.ok) {
      const errPayload =
        typeof parsedBody === 'object' && parsedBody !== null
          ? (parsedBody as ApiErrorPayload)
          : undefined;

      throw new ApiClientError({
        status: response.status,
        code: errPayload?.code || `HTTP_${response.status}`,
        message:
          errPayload?.message ||
          (typeof parsedBody === 'string' && parsedBody.trim()
            ? parsedBody.trim()
            : `Erro HTTP ${response.status}`),
        details: errPayload?.details,
      });
    }

    return parsedBody as TResponse;
  }

  return {
    tokenStorage,
    request: executeRequest,
    get<TResponse>(path: string, reqOptions?: Omit<ApiRequestOptions, 'method' | 'body'>) {
      return executeRequest<TResponse>(path, { ...reqOptions, method: 'GET' });
    },
    post<TResponse, TBody = unknown>(
      path: string,
      body?: TBody,
      reqOptions?: Omit<ApiRequestOptions<TBody>, 'method' | 'body'>
    ) {
      return executeRequest<TResponse, TBody>(path, { ...reqOptions, method: 'POST', body });
    },
    put<TResponse, TBody = unknown>(
      path: string,
      body?: TBody,
      reqOptions?: Omit<ApiRequestOptions<TBody>, 'method' | 'body'>
    ) {
      return executeRequest<TResponse, TBody>(path, { ...reqOptions, method: 'PUT', body });
    },
    patch<TResponse, TBody = unknown>(
      path: string,
      body?: TBody,
      reqOptions?: Omit<ApiRequestOptions<TBody>, 'method' | 'body'>
    ) {
      return executeRequest<TResponse, TBody>(path, { ...reqOptions, method: 'PATCH', body });
    },
    delete<TResponse>(path: string, reqOptions?: Omit<ApiRequestOptions, 'method' | 'body'>) {
      return executeRequest<TResponse>(path, { ...reqOptions, method: 'DELETE' });
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
