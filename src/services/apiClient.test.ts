import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ApiClientError,
  buildUrl,
  createApiClient,
  type AuthTokens,
  type TokenStorage,
} from './apiClient.ts';

function createMemoryStorage(initial: AuthTokens | null = null): TokenStorage {
  let current = initial;
  return {
    getTokens: () => current,
    setTokens: (next) => {
      current = next;
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('buildUrl joins base URL, path, and non-empty query params cleanly', () => {
  assert.equal(
    buildUrl('https://api.senhorpao.com.br/', '/api/v1/me/ledger', {
      limit: 20,
      type: 'acumulo',
      empty: '',
      skipped: undefined,
    }),
    'https://api.senhorpao.com.br/api/v1/me/ledger?limit=20&type=acumulo'
  );
});

test('apiClient sends Bearer token and Idempotency-Key headers', async () => {
  let capturedUrl = '';
  let capturedAuth = '';
  let capturedIdempotency = '';

  const client = createApiClient({
    baseUrl: 'https://api.senhorpao.com.br',
    tokenStorage: createMemoryStorage({ accessToken: 'tok-abc' }),
    fetchImpl: async (input, init) => {
      capturedUrl = String(input);
      const headers = init?.headers as Record<string, string>;
      capturedAuth = headers.Authorization;
      capturedIdempotency = headers['Idempotency-Key'];
      return jsonResponse({ ok: true, pointsEarned: 15 });
    },
  });

  const data = await client.post<{ ok: boolean; pointsEarned: number }>(
    '/api/v1/staff/purchases',
    { cupomFiscal: 'CF-9001', totalReais: 75 },
    { idempotencyKey: 'CF-9001' }
  );

  assert.equal(capturedUrl, 'https://api.senhorpao.com.br/api/v1/staff/purchases');
  assert.equal(capturedAuth, 'Bearer tok-abc');
  assert.equal(capturedIdempotency, 'CF-9001');
  assert.equal(data.pointsEarned, 15);
});

test('apiClient retries once after 401 using refresh token', async () => {
  let calls = 0;
  let refreshCalls = 0;

  const storage = createMemoryStorage({
    accessToken: 'expired-token',
    refreshToken: 'refresh-123',
  });

  const client = createApiClient({
    baseUrl: 'https://api.senhorpao.com.br',
    tokenStorage: storage,
    onRefreshToken: async (refreshToken) => {
      refreshCalls += 1;
      assert.equal(refreshToken, 'refresh-123');
      return { accessToken: 'fresh-token', refreshToken: 'refresh-456' };
    },
    fetchImpl: async (_input, init) => {
      calls += 1;
      const headers = init?.headers as Record<string, string>;
      if (headers.Authorization === 'Bearer expired-token') {
        return jsonResponse({ code: 'TOKEN_EXPIRED', message: 'Expired' }, 401);
      }
      assert.equal(headers.Authorization, 'Bearer fresh-token');
      return jsonResponse({ memberId: 'mem-titular-01' });
    },
  });

  const res = await client.get<{ memberId: string }>('/api/v1/me/wallet');
  assert.equal(res.memberId, 'mem-titular-01');
  assert.equal(calls, 2);
  assert.equal(refreshCalls, 1);
  assert.equal(storage.getTokens()?.accessToken, 'fresh-token');
});

test('apiClient surfaces structured ApiClientError on 4xx/5xx responses', async () => {
  const client = createApiClient({
    baseUrl: 'https://api.senhorpao.com.br',
    tokenStorage: createMemoryStorage(null),
    fetchImpl: async () =>
      jsonResponse(
        {
          code: 'DUPLICATE_FISCAL_RECEIPT',
          message: 'Cupom fiscal já lançado.',
          details: { cupomFiscal: 'CF-1001' },
        },
        409
      ),
  });

  await assert.rejects(
    () => client.post('/api/v1/staff/purchases', { cupomFiscal: 'CF-1001' }),
    (err: unknown) => {
      assert.ok(err instanceof ApiClientError);
      assert.equal(err.status, 409);
      assert.equal(err.code, 'DUPLICATE_FISCAL_RECEIPT');
      assert.equal(err.message, 'Cupom fiscal já lançado.');
      assert.deepEqual(err.details, { cupomFiscal: 'CF-1001' });
      return true;
    }
  );
});
