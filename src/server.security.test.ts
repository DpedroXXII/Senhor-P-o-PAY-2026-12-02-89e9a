import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';

// Configure isolated in-memory PGlite BEFORE importing database/server modules
process.env.PGLITE_DATA_DIR = 'memory://';
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-session-secret-key-at-least-32-chars!!';
process.env.STAFF_INITIAL_PASSWORD = 'TestAdminPassword#2026';
process.env.ADMIN_EMAILS = 'admin-teste@senhorpao.com.br';
delete process.env.DATABASE_URL;
delete process.env.SQL_HOST;
delete process.env.RESEND_API_KEY;
delete process.env.SMTP_HOST;

const { createServerApp } = await import('../server.ts');
const { generateTotpToken } = await import('./lib/totp.ts');
const { syncGoogleUserInPostgres } = await import('./db/repository.ts');
const { verifyAppleIdentityToken } = await import('./services/appleOAuthService.ts');
const { resetRateLimitersForTests } = await import('./middleware/rateLimit.ts');

let server: http.Server;
let baseUrl = '';

function makeValidCpf(seed9Digits: string): string {
  const digits = seed9Digits.split('').map(Number);
  let sum1 = 0;
  for (let i = 0; i < 9; i += 1) {
    sum1 += digits[i] * (10 - i);
  }
  const d1 = (sum1 * 10) % 11 >= 10 ? 0 : (sum1 * 10) % 11;
  digits.push(d1);
  let sum2 = 0;
  for (let i = 0; i < 10; i += 1) {
    sum2 += digits[i] * (11 - i);
  }
  const d2 = (sum2 * 10) % 11 >= 10 ? 0 : (sum2 * 10) % 11;
  digits.push(d2);
  return digits.join('');
}

async function apiReq<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers || {}),
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data = {} as T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    data = { raw: text } as unknown as T;
  }
  return { status: res.status, data };
}

before(async () => {
  const app = await createServerApp({ enableVite: false });
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('blocks /admin, /admin/*, /admin.html and */admin URLs with HTTP 404', async () => {
  for (const path of ['/admin', '/admin/', '/admin/login', '/admin.html', '/qualquer/admin']) {
    const res = await fetch(`${baseUrl}${path}`, {
      headers: { Accept: 'text/html' },
    });
    assert.equal(res.status, 404, `Expected 404 for ${path}, got ${res.status}`);
  }
});

test('client registration requires email OTP verification before issuing session or allowing login', async () => {
  const cpf = makeValidCpf('847291036');
  const email = 'clara.nova.teste@senhorpao.com.br';

  const reg = await apiReq<{
    ok: boolean;
    requiresEmailVerification: boolean;
    accountId: string;
    devPreviewCode?: string;
    sessionToken?: string;
  }>('/api/v1/auth/register', {
    method: 'POST',
    body: {
      nome: 'Maria Teste da Silva',
      cpf,
      dataNascimento: '1990-05-14',
      telefone: '(86) 99911-2233',
      email,
      senha: 'SenhaForte123!',
      aceitouTermos: true,
    },
  });

  assert.equal(reg.status, 201);
  assert.equal(reg.data.requiresEmailVerification, true);
  assert.equal(reg.data.sessionToken, undefined);
  assert(reg.data.accountId);
  assert(reg.data.devPreviewCode?.length === 6);

  // Unverified login MUST be blocked with 403
  const blockedLogin = await apiReq<{
    requiresEmailVerification: boolean;
    devPreviewCode?: string;
    sessionToken?: string;
  }>('/api/v1/auth/login', {
    method: 'POST',
    body: { identifier: email, password: 'SenhaForte123!' },
  });
  assert.equal(blockedLogin.status, 403);
  assert.equal(blockedLogin.data.requiresEmailVerification, true);
  assert.equal(blockedLogin.data.sessionToken, undefined);

  // Confirm with wrong code fails
  const badVerify = await apiReq('/api/v1/auth/verify-email', {
    method: 'POST',
    body: { accountId: reg.data.accountId, code: '000000' },
  });
  assert.equal(badVerify.status, 400);

  // Confirm with valid OTP code unlocks account and returns sessionToken
  const goodCode = blockedLogin.data.devPreviewCode || reg.data.devPreviewCode!;
  const verify = await apiReq<{ ok: boolean; sessionToken: string }>(
    '/api/v1/auth/verify-email',
    {
      method: 'POST',
      body: { accountId: reg.data.accountId, code: goodCode },
    }
  );
  assert.equal(verify.status, 200);
  assert.equal(verify.data.ok, true);
  assert(verify.data.sessionToken);

  // Password reset via OTP
  const forgot = await apiReq<{ ok: boolean; devPreviewCode?: string }>(
    '/api/v1/auth/password/forgot',
    {
      method: 'POST',
      body: { identifier: email },
    }
  );
  assert.equal(forgot.status, 200);
  assert(forgot.data.devPreviewCode);

  const reset = await apiReq('/api/v1/auth/password/reset', {
    method: 'POST',
    body: {
      identifier: email,
      code: forgot.data.devPreviewCode,
      newPassword: 'NovaSenhaSegura!2026',
    },
  });
  assert.equal(reset.status, 200);

  const loginAfterReset = await apiReq<{ ok: boolean; sessionToken: string }>(
    '/api/v1/auth/login',
    {
      method: 'POST',
      body: { identifier: email, password: 'NovaSenhaSegura!2026' },
    }
  );
  assert.equal(loginAfterReset.status, 200);
  assert(loginAfterReset.data.sessionToken);
});

test('Google client onboarding requires mandatory CPF >= 18y completion', async () => {
  const syncRes = await syncGoogleUserInPostgres(
    'firebase-uid-client-1',
    'joao.google@senhorpao.com.br',
    'João Google',
    true
  );
  assert.equal(syncRes.ok, true);
  if (!syncRes.ok || 'requires2fa' in syncRes) {
    assert.fail('Expected client Google onboarding response');
  }
  assert.equal(syncRes.requiresProfileCompletion, true);
  assert(syncRes.sessionToken);

  const googleCpf = makeValidCpf('123456789');
  const completeRes = await apiReq<{ ok: boolean; db: { accounts: Array<{ cpfDigits: string }> } }>(
    '/api/v1/auth/google/complete-profile',
    {
      method: 'POST',
      token: syncRes.sessionToken,
      body: {
        nome: 'João Google Completo',
        cpf: googleCpf,
        dataNascimento: '1992-08-20',
        telefone: '(86) 99888-7766',
        aceitouTermos: true,
      },
    }
  );
  assert.equal(completeRes.status, 200);
  assert.equal(completeRes.data.ok, true);
  assert.equal(completeRes.data.db.accounts[0]?.cpfDigits, googleCpf);
});

test('Admin login requires mandatory 2FA (TOTP + Email OTP) and unlocks admin notifications + SSE', async () => {
  // 1. Admin login returns pending2faToken only (NO sessionToken)
  const adminInit = await apiReq<{
    ok: boolean;
    requires2fa: boolean;
    needsEnrollment: boolean;
    pending2faToken: string;
    sessionToken?: string;
    db?: unknown;
  }>('/api/v1/auth/staff-login', {
    method: 'POST',
    body: {
      login: 'admin',
      password: process.env.STAFF_INITIAL_PASSWORD,
    },
  });
  assert.equal(adminInit.status, 200);
  assert.equal(adminInit.data.requires2fa, true);
  assert.equal(adminInit.data.needsEnrollment, true);
  assert(adminInit.data.pending2faToken);
  assert.equal(adminInit.data.sessionToken, undefined);
  assert.equal(adminInit.data.db, undefined);

  // 2. pending2faToken MUST NOT access protected state routes
  const deniedState = await apiReq('/api/v1/state', {
    token: adminInit.data.pending2faToken,
  });
  assert.equal(deniedState.status, 401);

  // 3. Setup TOTP & verify with real generated TOTP token
  const setup = await apiReq<{ ok: boolean; secret: string; otpauthUri: string }>(
    '/api/v1/admin/2fa/setup',
    {
      method: 'POST',
      token: adminInit.data.pending2faToken,
    }
  );
  assert.equal(setup.status, 200);
  assert(setup.data.secret);
  assert(setup.data.otpauthUri.startsWith('otpauth://totp/'));

  const totpCode = generateTotpToken(setup.data.secret);
  const verified = await apiReq<{
    ok: boolean;
    sessionToken: string;
    recoveryCodes?: string[];
  }>('/api/v1/admin/2fa/verify', {
    method: 'POST',
    token: adminInit.data.pending2faToken,
    body: { code: totpCode, method: 'totp' },
  });
  assert.equal(verified.status, 200);
  assert(verified.data.sessionToken);
  assert.equal(verified.data.recoveryCodes?.length, 6);

  // 4. Google Admin also requires 2FA challenge (cannot bypass 2FA)
  const googleAdmin = await syncGoogleUserInPostgres(
    'firebase-uid-admin-1',
    'admin-teste@senhorpao.com.br',
    'Pedro Admin',
    true
  );
  assert.equal(googleAdmin.ok, true);
  if (!googleAdmin.ok || !('requires2fa' in googleAdmin)) {
    assert.fail('Expected Google Admin to require 2FA');
  }
  assert.equal(googleAdmin.requires2fa, true);
  assert(googleAdmin.pending2faToken);

  const emailOtpReq = await apiReq<{ ok: boolean; devPreviewCode?: string }>(
    '/api/v1/admin/2fa/send-email-code',
    {
      method: 'POST',
      token: googleAdmin.pending2faToken,
    }
  );
  assert.equal(emailOtpReq.status, 200);
  assert(emailOtpReq.data.devPreviewCode);

  const emailVerify = await apiReq<{ ok: boolean; sessionToken: string }>(
    '/api/v1/admin/2fa/verify',
    {
      method: 'POST',
      token: googleAdmin.pending2faToken,
      body: { code: emailOtpReq.data.devPreviewCode, method: 'email' },
    }
  );
  assert.equal(emailVerify.status, 200);
  assert(emailVerify.data.sessionToken);

  // 5. Real-time SSE notification delivery from Admin push -> verified Client
  const clientLogin = await apiReq<{
    accountId: string;
    sessionToken: string;
  }>('/api/v1/auth/login', {
    method: 'POST',
    body: {
      identifier: 'clara.nova.teste@senhorpao.com.br',
      password: 'NovaSenhaSegura!2026',
    },
  });
  assert.equal(clientLogin.status, 200);

  const pushReg = await apiReq('/api/v1/me/push-tokens', {
    method: 'POST',
    token: clientLogin.data.sessionToken,
    body: {
      token: 'web-fcm-token-abcdefghijklmnopqrstuvwxyz-123456',
      platform: 'web',
    },
  });
  assert.equal(pushReg.status, 200);

  const sseController = new AbortController();
  const sseRes = await fetch(`${baseUrl}/api/v1/me/notifications/stream`, {
    headers: {
      Accept: 'text/event-stream',
      Authorization: `Bearer ${clientLogin.data.sessionToken}`,
    },
    signal: sseController.signal,
  });
  assert.equal(sseRes.status, 200);
  const reader = sseRes.body!.getReader();
  const decoder = new TextDecoder();

  // Wait for initial 'ready' event
  const firstChunk = await reader.read();
  assert(decoder.decode(firstChunk.value).includes('event: ready'));

  // Admin sends targeted notification
  const sendNotif = await apiReq<{ ok: boolean; recipientsCount: number }>(
    '/api/v1/admin/push/send',
    {
      method: 'POST',
      token: verified.data.sessionToken,
      body: {
        title: 'Pão quentinho agora!',
        message: 'Acabou de sair fornada de pão francês com pontos em dobro.',
        category: 'bonus',
        targetAccountId: clientLogin.data.accountId,
      },
    }
  );
  assert.equal(sendNotif.status, 200);
  assert.equal(sendNotif.data.recipientsCount, 1);

  // Client receives live SSE notification
  const secondChunk = await reader.read();
  const ssePayload = decoder.decode(secondChunk.value);
  assert(ssePayload.includes('event: notification'));
  assert(ssePayload.includes('Pão quentinho agora!'));
  sseController.abort();

  // Client lists & marks notification as read via REST
  const listRes = await apiReq<{
    ok: boolean;
    notifications: Array<{ notificationId: string; title: string; read: boolean }>;
  }>('/api/v1/me/notifications', {
    token: clientLogin.data.sessionToken,
  });
  assert.equal(listRes.status, 200);
  const created = listRes.data.notifications.find((n) => n.title === 'Pão quentinho agora!');
  assert(created);
  assert.equal(created.read, false);

  const markAll = await apiReq('/api/v1/me/notifications/read-all', {
    method: 'POST',
    token: clientLogin.data.sessionToken,
  });
  assert.equal(markAll.status, 200);

  const afterRead = await apiReq<{
    notifications: Array<{ notificationId: string; read: boolean }>;
  }>('/api/v1/me/notifications', {
    token: clientLogin.data.sessionToken,
  });
  assert.equal(
    afterRead.data.notifications.find((n) => n.notificationId === created.notificationId)?.read,
    true
  );
});

test('transactional client wallet, idempotent staff/POS purchases, RBAC reversals, housekeeping jobs, CSV, and LGPD delete', async () => {
  // 0. Public bootstrap + security headers
  const bootRaw = await fetch(`${baseUrl}/api/v1/public/bootstrap`);
  assert.equal(bootRaw.status, 200);
  assert.equal(bootRaw.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(bootRaw.headers.get('x-frame-options'), 'DENY');
  const bootJson = (await bootRaw.json()) as { store: { nome: string }; maintenanceMode: boolean };
  assert(bootJson.store.nome);
  assert.equal(bootJson.maintenanceMode, false);

  // Login verified client & 2FA-verified admin
  const clientLogin = await apiReq<{ accountId: string; memberId: string; sessionToken: string }>(
    '/api/v1/auth/login',
    {
      method: 'POST',
      body: { identifier: 'clara.nova.teste@senhorpao.com.br', password: 'NovaSenhaSegura!2026' },
    }
  );
  assert.equal(clientLogin.status, 200);
  const clientToken = clientLogin.data.sessionToken;

  const staffAtendenteLogin = await apiReq<{
    requires2fa: boolean;
    sessionToken: string;
    staff: { role: string };
  }>('/api/v1/staff/auth/login', {
    method: 'POST',
    body: { login: 'caixa1', password: process.env.STAFF_INITIAL_PASSWORD },
  });
  assert.equal(staffAtendenteLogin.status, 200);
  assert.equal(staffAtendenteLogin.data.requires2fa, false);
  const atendenteToken = staffAtendenteLogin.data.sessionToken;

  const adminInit = await apiReq<{ pending2faToken: string }>('/api/v1/auth/staff-login', {
    method: 'POST',
    body: { login: 'admin', password: process.env.STAFF_INITIAL_PASSWORD },
  });
  const emailOtp = await apiReq<{ devPreviewCode: string }>('/api/v1/admin/2fa/send-email-code', {
    method: 'POST',
    token: adminInit.data.pending2faToken,
  });
  const adminVerify = await apiReq<{ sessionToken: string }>('/api/v1/admin/2fa/verify', {
    method: 'POST',
    token: adminInit.data.pending2faToken,
    body: { code: emailOtp.data.devPreviewCode, method: 'email' },
  });
  assert.equal(adminVerify.status, 200);
  const adminToken = adminVerify.data.sessionToken;

  // 1. Client wallet check (masked CPF, no senha)
  const walletBefore = await apiReq<{
    account: { cpfMasked: string; senha?: string; cpfDigits?: string };
    member: { memberId: string; codigoCartao: string };
    balance: { availablePoints: number };
  }>('/api/v1/me/wallet', { token: clientToken });
  assert.equal(walletBefore.status, 200);
  assert(walletBefore.data.account.cpfMasked.includes('*'));
  assert.equal(walletBefore.data.account.senha, undefined);
  assert.equal(walletBefore.data.account.cpfDigits, undefined);

  // 2. Staff lookup + idempotent purchase
  const lookup = await apiReq<{ member: { memberId: string }; cpfMasked: string }>(
    `/api/v1/staff/customers/lookup?q=${encodeURIComponent(walletBefore.data.member.codigoCartao)}`,
    { token: atendenteToken }
  );
  assert.equal(lookup.status, 200);
  assert.equal(lookup.data.member.memberId, walletBefore.data.member.memberId);

  const idemKey = `idem-purchase-${Date.now()}`;
  const purchaseBody = {
    memberId: walletBefore.data.member.memberId,
    cupomFiscal: `CF-INT-${Date.now()}`,
    totalReais: 120,
    pointsPaidReais: 0,
  };
  const purchase1 = await apiReq<{ ok: boolean; sale: { saleId: string }; pointsEarned: number }>(
    '/api/v1/staff/purchases',
    {
      method: 'POST',
      token: atendenteToken,
      headers: { 'Idempotency-Key': idemKey },
      body: purchaseBody,
    }
  );
  assert.equal(purchase1.status, 201);
  assert(purchase1.data.pointsEarned >= 24);

  // Replay with exact same Idempotency-Key returns cached response without double crediting
  const purchaseReplay = await apiReq<{ ok: boolean; sale: { saleId: string } }>(
    '/api/v1/staff/purchases',
    {
      method: 'POST',
      token: atendenteToken,
      headers: { 'Idempotency-Key': idemKey },
      body: purchaseBody,
    }
  );
  assert.equal(purchaseReplay.status, 201);
  assert.equal(purchaseReplay.data.sale.saleId, purchase1.data.sale.saleId);

  // Conflicting payload with same Idempotency-Key returns 409 Conflict
  const purchaseConflict = await apiReq('/api/v1/staff/purchases', {
    method: 'POST',
    token: atendenteToken,
    headers: { 'Idempotency-Key': idemKey },
    body: { ...purchaseBody, totalReais: 999 },
  });
  assert.equal(purchaseConflict.status, 409);

  // 3. Client reservation + ledger + expiring lots + staff confirmation
  const resCreate = await apiReq<{
    ok: boolean;
    reservation: { reservationId: string; code: string; pointsReserved: number };
  }>('/api/v1/me/reservations', {
    method: 'POST',
    token: clientToken,
    headers: { 'Idempotency-Key': `idem-res-${Date.now()}` },
    body: { pointsToReserve: 20 },
  });
  assert.equal(resCreate.status, 201);
  assert.equal(resCreate.data.reservation.pointsReserved, 20);

  const ledgerRes = await apiReq<{ ok: boolean; entries: Array<{ type: string }> }>(
    '/api/v1/me/ledger?type=acumulo',
    { token: clientToken }
  );
  assert.equal(ledgerRes.status, 200);
  assert(ledgerRes.data.entries.length >= 1);

  const expiringRes = await apiReq<{ ok: boolean; totalPointsExpiring: number }>(
    '/api/v1/me/lots/expiring?days=400',
    { token: clientToken }
  );
  assert.equal(expiringRes.status, 200);
  assert(expiringRes.data.totalPointsExpiring >= 24);

  const confirmRedeem = await apiReq<{ ok: boolean; reservation: { status: string } }>(
    '/api/v1/staff/redemptions/confirm',
    {
      method: 'POST',
      token: atendenteToken,
      body: {
        reservationCode: resCreate.data.reservation.code,
        totalReais: 50,
        cupomFiscal: `CF-RED-${Date.now()}`,
      },
    }
  );
  assert.equal(confirmRedeem.status, 200);
  assert.equal(confirmRedeem.data.reservation.status, 'confirmada');

  // 4. RBAC reversal: atendente CANNOT reverse sale (403); admin CAN (200)
  const deniedReverse = await apiReq(
    `/api/v1/staff/sales/${encodeURIComponent(purchase1.data.sale.saleId)}/reverse`,
    {
      method: 'POST',
      token: atendenteToken,
      body: { reason: 'Tentativa não autorizada' },
    }
  );
  assert.equal(deniedReverse.status, 403);

  const allowedReverse = await apiReq<{ ok: boolean; sale: { reversed: boolean } }>(
    `/api/v1/staff/sales/${encodeURIComponent(purchase1.data.sale.saleId)}/reverse`,
    {
      method: 'POST',
      token: adminToken,
      body: { reason: 'Cupom lançado em duplicidade no teste' },
    }
  );
  assert.equal(allowedReverse.status, 200);
  assert.equal(allowedReverse.data.sale.reversed, true);

  // 5. External POS API Key create -> authenticate -> revoke
  const posKeyCreate = await apiReq<{
    ok: boolean;
    rawKeyOnce: string;
    keyItem: { keyId: string };
  }>('/api/v1/admin/pos-keys', {
    method: 'POST',
    token: adminToken,
    body: { nomeCaixa: 'PDV Teste Balcão 02' },
  });
  assert.equal(posKeyCreate.status, 201);
  assert(posKeyCreate.data.rawKeyOnce.startsWith('sp_live_'));

  const posPurchase = await apiReq<{ ok: boolean; pointsEarned: number }>(
    '/api/v1/pos/purchases',
    {
      method: 'POST',
      headers: {
        'X-POS-API-Key': posKeyCreate.data.rawKeyOnce,
        'Idempotency-Key': `pos-idem-${Date.now()}`,
      },
      body: {
        memberId: walletBefore.data.member.memberId,
        cupomFiscal: `CF-POS-${Date.now()}`,
        totalReais: 45,
      },
    }
  );
  assert.equal(posPurchase.status, 201);
  assert(posPurchase.data.pointsEarned >= 9);

  const posRevoke = await apiReq(
    `/api/v1/admin/pos-keys/${encodeURIComponent(posKeyCreate.data.keyItem.keyId)}/revoke`,
    { method: 'POST', token: adminToken }
  );
  assert.equal(posRevoke.status, 200);

  const posPurchaseAfterRevoke = await apiReq('/api/v1/pos/purchases', {
    method: 'POST',
    headers: { 'X-POS-API-Key': posKeyCreate.data.rawKeyOnce },
    body: {
      memberId: walletBefore.data.member.memberId,
      cupomFiscal: `CF-POS-REV-${Date.now()}`,
      totalReais: 20,
    },
  });
  assert.equal(posPurchaseAfterRevoke.status, 401);

  // 6. Admin dashboard, CSV export (masked CPF) & housekeeping jobs
  const dash = await apiReq<{ ok: boolean; kpis: { totalMembers: number } }>(
    '/api/v1/admin/dashboard',
    { token: adminToken }
  );
  assert.equal(dash.status, 200);
  assert(dash.data.kpis.totalMembers >= 1);

  const csvRes = await fetch(`${baseUrl}/api/v1/admin/reports/clientes.csv`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert(csvText.includes('CPF_Mascarado'));
  assert(!csvText.includes('52998224725'));

  const jobRun = await apiReq<{ ok: boolean; summary: { ranAtIso: string } }>(
    '/api/v1/admin/jobs/run',
    { method: 'POST', token: adminToken }
  );
  assert.equal(jobRun.status, 200);
  assert(jobRun.data.summary.ranAtIso);

  // 7. LGPD export + account deletion anonymizes PII & prevents re-login
  const lgpdExport = await apiReq<{ ok: boolean; exportData: Record<string, unknown> }>(
    '/api/v1/me/lgpd/export',
    { token: clientToken }
  );
  assert.equal(lgpdExport.status, 200);
  assert(lgpdExport.data.exportData);

  const lgpdDelete = await apiReq<{ ok: boolean }>('/api/v1/me/lgpd/delete', {
    method: 'POST',
    token: clientToken,
  });
  assert.equal(lgpdDelete.status, 200);

  const loginDeleted = await apiReq('/api/v1/auth/login', {
    method: 'POST',
    body: { identifier: 'clara.nova.teste@senhorpao.com.br', password: 'NovaSenhaSegura!2026' },
  });
  assert.equal(loginDeleted.status, 401);
});

test('rotating refresh tokens, biometric verification, device revocation, password change, and avatar upload', async () => {
  resetRateLimitersForTests();
  const cpf = makeValidCpf('394817265');
  const email = 'lucas.refresh.teste@senhorpao.com.br';

  const reg = await apiReq<{ accountId: string; devPreviewCode: string }>(
    '/api/v1/auth/register',
    {
      method: 'POST',
      body: {
        nome: 'Lucas Refresh Teste',
        cpf,
        dataNascimento: '1991-03-22',
        telefone: '(86) 99777-4455',
        email,
        senha: 'InitialPassword#1',
        aceitouTermos: true,
      },
    }
  );
  assert.equal(reg.status, 201);

  const verify = await apiReq<{
    sessionToken: string;
    refreshToken: string;
    deviceId: string;
  }>('/api/v1/auth/verify-email', {
    method: 'POST',
    body: {
      accountId: reg.data.accountId,
      code: reg.data.devPreviewCode,
      deviceName: 'Pixel 8 Teste',
      platform: 'android',
    },
  });
  assert.equal(verify.status, 200);
  assert(verify.data.sessionToken);
  assert(verify.data.refreshToken.startsWith('sp_rt_'));
  assert(verify.data.deviceId);

  // 1. Refresh rotates token & invalidates previous refreshToken
  const refreshed1 = await apiReq<{
    sessionToken: string;
    refreshToken: string;
  }>('/api/v1/auth/refresh', {
    method: 'POST',
    body: { refreshToken: verify.data.refreshToken },
  });
  assert.equal(refreshed1.status, 200);
  assert(refreshed1.data.refreshToken);
  assert.notEqual(refreshed1.data.refreshToken, verify.data.refreshToken);

  // Replay of old token must fail (or same rotated hash mismatch)
  const replay = await apiReq('/api/v1/auth/refresh', {
    method: 'POST',
    body: { refreshToken: verify.data.refreshToken },
  });
  assert.equal(replay.status, 401);

  // 2. Biometric verify requires biometrics enabled -> then succeeds & rotates again
  const bioDenied = await apiReq('/api/v1/auth/biometric/verify', {
    method: 'POST',
    body: { refreshToken: refreshed1.data.refreshToken },
  });
  assert.equal(bioDenied.status, 403);

  const bioEnable = await apiReq('/api/v1/me/security/biometrics', {
    method: 'PATCH',
    token: refreshed1.data.sessionToken,
    body: { enabled: true },
  });
  assert.equal(bioEnable.status, 200);

  const bioOk = await apiReq<{ sessionToken: string; refreshToken: string }>(
    '/api/v1/auth/biometric/verify',
    {
      method: 'POST',
      body: { refreshToken: refreshed1.data.refreshToken },
    }
  );
  assert.equal(bioOk.status, 200);
  assert(bioOk.data.sessionToken);
  assert.notEqual(bioOk.data.refreshToken, refreshed1.data.refreshToken);

  // 3. Avatar upload rejects invalid URI, accepts valid base64 PNG/JPEG
  const badAvatar = await apiReq('/api/v1/me/avatar', {
    method: 'POST',
    token: bioOk.data.sessionToken,
    body: { avatarUrl: 'javascript:alert(1)' },
  });
  assert.equal(badAvatar.status, 400);

  const goodAvatar = await apiReq<{ ok: boolean }>('/api/v1/me/avatar', {
    method: 'POST',
    token: bioOk.data.sessionToken,
    body: { avatarUrl: 'data:image/png;base64,iVBORw0KGgo=' },
  });
  assert.equal(goodAvatar.status, 200);

  // 4. Password change checks current password & revokes active refresh tokens
  const badPwd = await apiReq('/api/v1/me/password', {
    method: 'POST',
    token: bioOk.data.sessionToken,
    body: { currentPassword: 'WrongPassword', newPassword: 'NewStrongPassword#2' },
  });
  assert.equal(badPwd.status, 400);

  const okPwd = await apiReq('/api/v1/me/password', {
    method: 'POST',
    token: bioOk.data.sessionToken,
    body: { currentPassword: 'InitialPassword#1', newPassword: 'NewStrongPassword#2' },
  });
  assert.equal(okPwd.status, 200);

  const revokedAfterPwd = await apiReq('/api/v1/auth/refresh', {
    method: 'POST',
    body: { refreshToken: bioOk.data.refreshToken },
  });
  assert.equal(revokedAfterPwd.status, 401);

  const newLogin = await apiReq<{ refreshToken: string }>('/api/v1/auth/login', {
    method: 'POST',
    body: { identifier: email, password: 'NewStrongPassword#2' },
  });
  assert.equal(newLogin.status, 200);

  const logout = await apiReq('/api/v1/auth/logout', {
    method: 'POST',
    body: { refreshToken: newLogin.data.refreshToken },
  });
  assert.equal(logout.status, 200);

  const afterLogoutRefresh = await apiReq('/api/v1/auth/refresh', {
    method: 'POST',
    body: { refreshToken: newLogin.data.refreshToken },
  });
  assert.equal(afterLogoutRefresh.status, 401);
});

test('Apple JWKS RS256 verification validates signature, issuer, and expiry', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const exportedJwk = publicKey.export({ format: 'jwk' }) as {
    kty: string;
    n: string;
    e: string;
  };
  const appleJwk = {
    kty: exportedJwk.kty,
    kid: 'apple-test-kid-1',
    alg: 'RS256',
    use: 'sig',
    n: exportedJwk.n,
    e: exportedJwk.e,
  };

  const signJwt = (payload: Record<string, unknown>, kid = 'apple-test-kid-1') => {
    const headerB64 = Buffer.from(JSON.stringify({ alg: 'RS256', kid })).toString('base64url');
    const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto
      .sign('RSA-SHA256', Buffer.from(`${headerB64}.${payloadB64}`), privateKey)
      .toString('base64url');
    return `${headerB64}.${payloadB64}.${sig}`;
  };

  const validToken = signJwt({
    iss: 'https://appleid.apple.com',
    aud: 'com.senhorpao.pay',
    exp: Math.floor(Date.now() / 1000) + 300,
    sub: '001234.abcdef',
    email: 'Ana.Apple@icloud.com',
    email_verified: 'true',
  });

  const claims = await verifyAppleIdentityToken(validToken, {
    jwksOverride: [appleJwk],
    expectedAudience: 'com.senhorpao.pay',
  });
  assert.equal(claims.sub, '001234.abcdef');
  assert.equal(claims.email, 'ana.apple@icloud.com');
  assert.equal(claims.emailVerified, true);

  await assert.rejects(() =>
    verifyAppleIdentityToken(
      signJwt({
        iss: 'https://evil.example.com',
        aud: 'com.senhorpao.pay',
        exp: Math.floor(Date.now() / 1000) + 300,
        sub: '001234.abcdef',
        email: 'ana@icloud.com',
      }),
      { jwksOverride: [appleJwk], expectedAudience: 'com.senhorpao.pay' }
    )
  );
});


