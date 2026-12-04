import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  authenticateStaffInPostgres,
  authenticateUnifiedInPostgres,
  loadFullDatabaseFromPostgres,
  loadPublicBootstrapFromPostgres,
  persistAuthorizedStateToPostgres,
  recordPublicDeletionRequestInPostgres,
  registerClientInPostgres,
  registerDevicePushTokenInPostgres,
  resetDemoDataInPostgres,
  sendAdminPushNotificationInPostgres,
  syncGoogleUserInPostgres,
  unregisterDevicePushTokenInPostgres,
  verifyEmailInPostgres,
} from './src/db/repository.ts';
import {
  changePendingEmailInPostgres,
  completeGoogleProfileInPostgres,
  confirmPasswordResetInPostgres,
  listNotificationsForAccountInPostgres,
  markAllNotificationsReadInPostgres,
  markNotificationReadInPostgres,
  requestPasswordResetInPostgres,
  resendEmailVerificationInPostgres,
  sendAdmin2faEmailCodeInPostgres,
  setupAdmin2faInPostgres,
  verifyAdmin2faInPostgres,
} from './src/db/authRepo.ts';
import {
  cancelClientReservationInPostgres,
  changeClientPasswordInPostgres,
  createClientReservationInPostgres,
  createVisitRatingInPostgres,
  deleteClientAccountLgpdInPostgres,
  exportClientLgpdDataInPostgres,
  getClientReferralsInPostgres,
  getClientWalletInPostgres,
  listClientDevicesInPostgres,
  listClientExpiringLotsInPostgres,
  listClientLedgerInPostgres,
  revokeClientDeviceInPostgres,
  updateClientAvatarInPostgres,
  updateClientBiometricsInPostgres,
  updateClientProfileInPostgres,
} from './src/db/clientRepo.ts';
import {
  adjustCustomerPointsInPostgres,
  authenticatePosApiKey,
  confirmBirthdayGiftInPostgres,
  confirmStaffRedemptionInPostgres,
  createAdminCampaignInPostgres,
  createAdminPosKeyInPostgres,
  createAdminStaffInPostgres,
  directStaffRedemptionInPostgres,
  exportAdminCsvReportInPostgres,
  getAdminDashboardInPostgres,
  getStaffShiftOperationsInPostgres,
  listAdminAuditLogsInPostgres,
  listAdminCampaignsInPostgres,
  listAdminCustomersInPostgres,
  listAdminPosKeysInPostgres,
  listAdminStaffInPostgres,
  lookupCustomerForStaffInPostgres,
  registerStaffPurchaseInPostgres,
  resetAdminStaffPasswordInPostgres,
  reverseSaleInPostgres,
  revokeAdminPosKeyInPostgres,
  rotateAdminPosKeyInPostgres,
  toggleAdminCampaignInPostgres,
  toggleAdminStaffInPostgres,
  updateAdminRulesInPostgres,
  updateAdminStoreInPostgres,
} from './src/db/staffPosRepo.ts';
import { subscribeAccountNotifications } from './src/services/notificationBus.ts';
import { executeWithIdempotency } from './src/services/idempotencyService.ts';
import { verifyAppleIdentityToken } from './src/services/appleOAuthService.ts';
import {
  getDatabaseProviderInfo,
  testDatabaseConnection,
} from './src/db/index.ts';
import { isSupabaseStorageConfigured } from './src/services/supabaseStorage.ts';
import {
  issueDeviceRefreshSessionInPostgres,
  revokeRefreshTokenInPostgres,
  rotateRefreshTokenInPostgres,
} from './src/db/sessionRepo.ts';
import {
  runHousekeepingJobsInPostgres,
  startHousekeepingSchedule,
} from './src/services/housekeepingWorker.ts';
import {
  isValidPushToken,
  normalizePushPlatform,
} from './src/utils/pushValidation.ts';
import {
  optionalAuth,
  requireAuth,
  requireFirebaseAuth,
  requirePending2faAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  createRateLimiter,
  securityHeadersMiddleware,
} from './src/middleware/rateLimit.ts';
import type {
  AppDatabase,
  LedgerEntryType,
  ProgramRules,
  StaffRole,
  StoreInfo,
} from './src/domain/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction =
  process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);

function isBlockedAdminPath(pathname: string): boolean {
  const clean = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  return (
    clean === '/admin' ||
    clean.startsWith('/admin/') ||
    clean === '/admin.html' ||
    clean.startsWith('/src/admin') ||
    clean.endsWith('/admin')
  );
}

export async function createServerApp(options?: { enableVite?: boolean }) {
  const enableVite = options?.enableVite ?? !isProduction;
  const app = express();
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '4mb' }));

  const authRateLimiter = createRateLimiter({
    name: 'auth',
    windowMs: 5 * 60_000,
    maxRequests: 35,
  });

  // Allowlisted CORS for Capacitor Android/iOS WebView & configured production domains (never wildcard *)
  const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOriginSet = new Set<string>([
    'https://localhost',
    'capacitor://localhost',
    'http://localhost:3000',
    ...configuredOrigins,
  ]);

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const normalizedOrigin = origin.replace(/\/+$/, '');
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      const isSameHost =
        typeof host === 'string' &&
        (normalizedOrigin === `https://${host}` ||
          normalizedOrigin === `http://${host}`);

      if (allowedOriginSet.has(normalizedOrigin) || isSameHost) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader(
          'Access-Control-Allow-Methods',
          'GET, POST, PUT, PATCH, DELETE, OPTIONS'
        );
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, Idempotency-Key, X-POS-API-Key'
        );
      }
    }
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // Health endpoint (lightweight, no eager DB startup probe)
  app.get('/api/v1/health', (_req, res) => {
    const dbInfo = getDatabaseProviderInfo();
    res.json({
      ok: true,
      database: dbInfo.provider,
      sslEnabled: dbInfo.sslEnabled,
      supabaseStorageConfigured: isSupabaseStorageConfigured(),
    });
  });

  // Public Play Store LGPD Account Deletion Request endpoint
  app.post('/api/v1/public/deletion-request', async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const reason =
        typeof req.body?.reason === 'string' ? req.body.reason.trim() : undefined;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res
          .status(400)
          .json({ error: 'Informe um endereço de e-mail válido.' });
      }
      const result = await recordPublicDeletionRequestInPostgres(email, reason);
      return res.status(201).json({ ok: true, protocol: result.protocol });
    } catch (error) {
      console.error('Public deletion request error:', error);
      return res
        .status(500)
        .json({ error: 'Não foi possível registrar sua solicitação agora.' });
    }
  });

  // Public bootstrap (store info + rules + optional authenticated snapshot)
  app.get('/api/v1/bootstrap', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const publicData = await loadPublicBootstrapFromPostgres();
      if (req.auth) {
        const dbSnapshot = await loadFullDatabaseFromPostgres(req.auth);
        return res.json({
          authenticated: true,
          auth: req.auth,
          ...publicData,
          db: dbSnapshot,
        });
      }
      return res.json({
        authenticated: false,
        ...publicData,
      });
    } catch (error) {
      console.error('Bootstrap route error:', error);
      return res.status(500).json({ error: 'Unable to load store configuration.' });
    }
  });

  // Contract alias: Public bootstrap (store info, rules, maintenanceMode)
  app.get('/api/v1/public/bootstrap', async (_req, res) => {
    try {
      const publicData = await loadPublicBootstrapFromPostgres();
      return res.json({
        store: publicData.store,
        programRules: publicData.programRules,
        maintenanceMode: Boolean(publicData.appConfig?.maintenanceMode),
        forceUpdate: Boolean(publicData.appConfig?.forceUpdate),
      });
    } catch (error) {
      console.error('Public bootstrap error:', error);
      return res.status(500).json({ error: 'Unable to load store configuration.' });
    }
  });

  const extractDeviceMeta = (req: express.Request) => {
    const platformRaw =
      typeof req.body?.platform === 'string' ? req.body.platform.trim() : 'web';
    const ua = String(req.headers['user-agent'] || '');
    const inferredDevice =
      typeof req.body?.deviceName === 'string' && req.body.deviceName.trim()
        ? req.body.deviceName.trim()
        : ua.includes('Android')
          ? 'Android'
          : ua.includes('iPhone') || ua.includes('iPad')
            ? 'iOS'
            : 'Navegador Web';
    return {
      deviceName: inferredDevice,
      platform: platformRaw,
    };
  };

  // Google Sign-In via Firebase Auth ID Token (dual alias /auth/google & /auth/oauth/google)
  const handleGoogleSignInRoute = async (req: AuthRequest, res: express.Response) => {
    try {
      const decoded = req.user;
      if (!decoded?.uid) {
        return res.status(401).json({ error: 'Invalid Firebase identity.' });
      }
      const result = await syncGoogleUserInPostgres(
        decoded.uid,
        decoded.email || `${decoded.uid}@firebase.local`,
        decoded.name || null,
        decoded.email_verified !== false
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      if ('requires2fa' in result && result.requires2fa) {
        return res.json({
          ok: true,
          kind: 'staff',
          role: result.user.role,
          requires2fa: true,
          needsEnrollment: result.needsEnrollment,
          pending2faToken: result.pending2faToken,
          maskedEmail: result.maskedEmail,
          user: result.user,
        });
      }
      const deviceMeta = extractDeviceMeta(req);
      const refreshMeta = await issueDeviceRefreshSessionInPostgres({
        subjectType: 'client',
        subjectId: result.accountId,
        role: 'cliente',
        accountId: result.accountId,
        memberId: result.memberId,
        email: result.user.email,
        deviceName: deviceMeta.deviceName,
        platform: deviceMeta.platform,
      });
      return res.json({
        ok: true,
        kind: 'cliente',
        role: 'cliente',
        requiresProfileCompletion: result.requiresProfileCompletion,
        accessToken: result.sessionToken,
        sessionToken: result.sessionToken,
        refreshToken: refreshMeta.refreshToken,
        deviceId: refreshMeta.deviceId,
        user: result.user,
        accountId: result.accountId,
        memberId: result.memberId,
        profileDraft: result.profileDraft,
        db: result.db,
      });
    } catch (error) {
      console.error('Google auth sync error:', error);
      return res.status(500).json({ error: 'Could not complete Google Sign-In.' });
    }
  };
  app.post('/api/v1/auth/google', requireFirebaseAuth, handleGoogleSignInRoute);
  app.post('/api/v1/auth/oauth/google', requireFirebaseAuth, handleGoogleSignInRoute);

  // Apple Sign-In via Apple JWKS Identity Token
  app.post('/api/v1/auth/oauth/apple', authRateLimiter, async (req, res) => {
    try {
      const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : '';
      const fullName =
        typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : null;
      if (!idToken.trim()) {
        return res.status(400).json({ error: 'Token Apple ausente.' });
      }
      const claims = await verifyAppleIdentityToken(idToken);
      const result = await syncGoogleUserInPostgres(
        `apple:${claims.sub}`,
        claims.email,
        fullName,
        claims.emailVerified
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      if ('requires2fa' in result && result.requires2fa) {
        return res.json({
          ok: true,
          kind: 'staff',
          role: result.user.role,
          requires2fa: true,
          needsEnrollment: result.needsEnrollment,
          pending2faToken: result.pending2faToken,
          maskedEmail: result.maskedEmail,
          user: result.user,
        });
      }
      const deviceMeta = extractDeviceMeta(req);
      const refreshMeta = await issueDeviceRefreshSessionInPostgres({
        subjectType: 'client',
        subjectId: result.accountId,
        role: 'cliente',
        accountId: result.accountId,
        memberId: result.memberId,
        email: result.user.email,
        deviceName: deviceMeta.deviceName,
        platform: deviceMeta.platform,
      });
      return res.json({
        ok: true,
        kind: 'cliente',
        role: 'cliente',
        requiresProfileCompletion: result.requiresProfileCompletion,
        accessToken: result.sessionToken,
        sessionToken: result.sessionToken,
        refreshToken: refreshMeta.refreshToken,
        deviceId: refreshMeta.deviceId,
        user: result.user,
        accountId: result.accountId,
        memberId: result.memberId,
        profileDraft: result.profileDraft,
        db: result.db,
      });
    } catch (error) {
      console.error('Apple OAuth error:', error);
      return res.status(401).json({
        error:
          error instanceof Error
            ? error.message
            : 'Não foi possível validar o login com Apple.',
      });
    }
  });

  // Complete Google user profile (CPF, birth date >= 18y, phone, legal terms)
  app.post('/api/v1/auth/google/complete-profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const accountId = req.auth?.accountId;
      if (!accountId) {
        return res.status(403).json({ error: 'Conta não identificada para completar cadastro.' });
      }
      const result = await completeGoogleProfileInPostgres(accountId, {
        nome: String(req.body?.nome || ''),
        cpf: String(req.body?.cpf || ''),
        dataNascimento: String(req.body?.dataNascimento || ''),
        telefone: String(req.body?.telefone || ''),
        aceitouTermos: Boolean(req.body?.aceitouTermos),
        codigoIndicacao:
          typeof req.body?.codigoIndicacao === 'string'
            ? req.body.codigoIndicacao
            : undefined,
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json({
        ok: true,
        accountId: result.accountId,
        memberId: result.memberId,
        db: result.db,
      });
    } catch (error) {
      console.error('Complete Google profile error:', error);
      return res.status(500).json({ error: 'Erro ao completar seu cadastro.' });
    }
  });

  // Unified Login (Client Email/CPF OR Staff/Admin Login -> server detects role)
  app.post('/api/v1/auth/login', authRateLimiter, async (req, res) => {
    try {
      const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!identifier.trim() || !password.trim()) {
        return res.status(400).json({ error: 'Informe seu e-mail, CPF ou login e sua senha.' });
      }
      const result = await authenticateUnifiedInPostgres(identifier, password);
      if (!result.ok) {
        return res.status(result.status).json({
          error: result.error,
          lockedUntilIso: 'lockedUntilIso' in result ? result.lockedUntilIso : null,
          requiresEmailVerification:
            'requiresEmailVerification' in result ? result.requiresEmailVerification : false,
          accountId: 'accountId' in result ? result.accountId : undefined,
          memberId: 'memberId' in result ? result.memberId : undefined,
          email: 'email' in result ? result.email : undefined,
          emailMasked: 'emailMasked' in result ? result.emailMasked : undefined,
          delivered: 'delivered' in result ? result.delivered : undefined,
          devPreviewCode: 'devPreviewCode' in result ? result.devPreviewCode : undefined,
        });
      }
      if (result.kind === 'staff') {
        if ('requires2fa' in result && result.requires2fa) {
          return res.json({
            ok: true,
            kind: 'staff',
            role: result.role,
            requires2fa: true,
            needsEnrollment: result.needsEnrollment,
            pending2faToken: result.pending2faToken,
            maskedEmail: result.maskedEmail,
            staff: result.staff,
          });
        }
        const deviceMeta = extractDeviceMeta(req);
        const refreshMeta = await issueDeviceRefreshSessionInPostgres({
          subjectType: 'staff',
          subjectId: result.staff.staffId,
          role: result.role,
          staffId: result.staff.staffId,
          email: result.staff.login,
          deviceName: deviceMeta.deviceName,
          platform: deviceMeta.platform,
        });
        return res.json({
          ok: true,
          kind: 'staff',
          role: result.role,
          requires2fa: false,
          staff: result.staff,
          accessToken: result.sessionToken,
          sessionToken: result.sessionToken,
          refreshToken: refreshMeta.refreshToken,
          db: result.db,
        });
      }
      const deviceMeta = extractDeviceMeta(req);
      const refreshMeta = await issueDeviceRefreshSessionInPostgres({
        subjectType: 'client',
        subjectId: result.accountId,
        role: 'cliente',
        accountId: result.accountId,
        memberId: result.memberId,
        email: result.db.accounts.find((a) => a.accountId === result.accountId)?.email,
        deviceName: deviceMeta.deviceName,
        platform: deviceMeta.platform,
      });
      return res.json({
        ok: true,
        kind: 'cliente',
        role: 'cliente',
        accountId: result.accountId,
        memberId: result.memberId,
        profileCompleted: result.profileCompleted,
        accessToken: result.sessionToken,
        sessionToken: result.sessionToken,
        refreshToken: refreshMeta.refreshToken,
        deviceId: refreshMeta.deviceId,
        db: result.db,
      });
    } catch (error) {
      console.error('Unified login error:', error);
      return res.status(500).json({ error: 'Erro ao autenticar usuário.' });
    }
  });

  // Client Registration (requires email OTP confirmation before issuing sessionToken)
  app.post('/api/v1/auth/register', authRateLimiter, async (req, res) => {
    try {
      const result = await registerClientInPostgres({
        nome: String(req.body?.nome || ''),
        cpf: String(req.body?.cpf || ''),
        dataNascimento: String(req.body?.dataNascimento || ''),
        telefone: String(req.body?.telefone || ''),
        email: String(req.body?.email || ''),
        senha: String(req.body?.senha || ''),
        aceitouTermos: Boolean(req.body?.aceitouTermos),
        codigoIndicacao:
          typeof req.body?.codigoIndicacao === 'string'
            ? req.body.codigoIndicacao
            : undefined,
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.status(201).json({
        ok: true,
        requiresEmailVerification: true,
        accountId: result.accountId,
        memberId: result.memberId,
        emailMasked: result.emailMasked,
        delivered: result.delivered,
        devPreviewCode: result.devPreviewCode,
      });
    } catch (error) {
      console.error('Client registration error:', error);
      return res.status(500).json({ error: 'Erro ao criar conta.' });
    }
  });

  // Verify Email OTP (unlocks account and returns sessionToken + db snapshot)
  app.post('/api/v1/auth/verify-email', authRateLimiter, optionalAuth, async (req: AuthRequest, res) => {
    try {
      const accountId = req.auth?.accountId || String(req.body?.accountId || '');
      const code = String(req.body?.code || '');
      if (!accountId || (req.auth?.accountId && req.auth.accountId !== accountId)) {
        return res.status(403).json({ error: 'Acesso negado.' });
      }
      const result = await verifyEmailInPostgres(accountId, code);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      const deviceMeta = extractDeviceMeta(req);
      const refreshMeta = await issueDeviceRefreshSessionInPostgres({
        subjectType: 'client',
        subjectId: result.accountId,
        role: 'cliente',
        accountId: result.accountId,
        memberId: result.memberId,
        deviceName: deviceMeta.deviceName,
        platform: deviceMeta.platform,
      });
      return res.json({
        ok: true,
        accountId: result.accountId,
        memberId: result.memberId,
        profileCompleted: result.profileCompleted,
        accessToken: result.sessionToken,
        sessionToken: result.sessionToken,
        refreshToken: refreshMeta.refreshToken,
        deviceId: refreshMeta.deviceId,
        db: result.db,
      });
    } catch (error) {
      console.error('Verify email error:', error);
      return res.status(500).json({ error: 'Erro ao verificar e-mail.' });
    }
  });

  // Resend Email Verification OTP (60s cooldown)
  app.post('/api/v1/auth/verify-email/resend', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const accountId = req.auth?.accountId || String(req.body?.accountId || '');
      if (!accountId) {
        return res.status(400).json({ error: 'Informe a conta para reenviar o código.' });
      }
      const result = await resendEmailVerificationInPostgres(accountId);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Resend verification OTP error:', error);
      return res.status(500).json({ error: 'Erro ao reenviar código de verificação.' });
    }
  });

  // Change pending email before verification and send fresh OTP
  app.post('/api/v1/auth/verify-email/change', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const accountId = req.auth?.accountId || String(req.body?.accountId || '');
      const newEmail = String(req.body?.newEmail || '');
      if (!accountId || !newEmail.trim()) {
        return res.status(400).json({ error: 'Informe a conta e o novo e-mail.' });
      }
      const result = await changePendingEmailInPostgres(accountId, newEmail);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Change pending email error:', error);
      return res.status(500).json({ error: 'Erro ao atualizar e-mail de verificação.' });
    }
  });

  // Forgot Password OTP request
  app.post('/api/v1/auth/password/forgot', authRateLimiter, async (req, res) => {
    try {
      const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
      if (!identifier.trim()) {
        return res.status(400).json({ error: 'Informe seu e-mail ou CPF cadastrado.' });
      }
      const result = await requestPasswordResetInPostgres(identifier);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Password forgot error:', error);
      return res.status(500).json({ error: 'Erro ao solicitar redefinição de senha.' });
    }
  });

  // Reset Password using OTP
  app.post('/api/v1/auth/password/reset', async (req, res) => {
    try {
      const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (!identifier.trim() || !code.trim() || !newPassword) {
        return res.status(400).json({ error: 'Preencha identificador, código e nova senha.' });
      }
      const result = await confirmPasswordResetInPostgres({
        identifier,
        code,
        newPassword,
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Password reset error:', error);
      return res.status(500).json({ error: 'Erro ao redefinir senha.' });
    }
  });

  // Staff / Admin Login (admin & gerente receive pending2faToken; atendente logs directly)
  const handleStaffLoginRoute = async (req: express.Request, res: express.Response) => {
    try {
      const login = typeof req.body?.login === 'string' ? req.body.login : '';
      const password =
        typeof req.body?.password === 'string'
          ? req.body.password
          : typeof req.body?.senha === 'string'
            ? req.body.senha
            : '';
      if (!login.trim() || !password.trim()) {
        return res.status(400).json({ error: 'Informe login e senha da equipe.' });
      }
      const result = await authenticateStaffInPostgres(login, password);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      if ('requires2fa' in result && result.requires2fa) {
        return res.json({
          ok: true,
          requires2fa: true,
          needsEnrollment: result.needsEnrollment,
          pending2faToken: result.pending2faToken,
          maskedEmail: result.maskedEmail,
          staff: result.staff,
        });
      }
      const deviceMeta = extractDeviceMeta(req);
      const refreshMeta = await issueDeviceRefreshSessionInPostgres({
        subjectType: 'staff',
        subjectId: result.staff.staffId,
        role: result.staff.role,
        staffId: result.staff.staffId,
        email: result.staff.login,
        deviceName: deviceMeta.deviceName,
        platform: deviceMeta.platform,
      });
      return res.json({
        ok: true,
        requires2fa: false,
        staff: result.staff,
        accessToken: result.sessionToken,
        sessionToken: result.sessionToken,
        refreshToken: refreshMeta.refreshToken,
        db: result.db,
      });
    } catch (error) {
      console.error('Staff login error:', error);
      return res.status(500).json({ error: 'Erro ao autenticar equipe.' });
    }
  };
  app.post('/api/v1/auth/staff-login', authRateLimiter, handleStaffLoginRoute);
  app.post('/api/v1/staff/auth/login', authRateLimiter, handleStaffLoginRoute);

  // Admin 2FA Setup (TOTP QR + Secret for enrollment)
  app.post('/api/v1/admin/2fa/setup', requirePending2faAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.pending2fa) {
        return res.status(401).json({ error: 'Desafio 2FA inválido.' });
      }
      const result = await setupAdmin2faInPostgres(req.pending2fa);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Admin 2FA setup error:', error);
      return res.status(500).json({ error: 'Erro ao configurar verificação em 2 etapas.' });
    }
  });

  // Admin 2FA Send Email 6-digit OTP
  app.post(
    '/api/v1/admin/2fa/send-email-code',
    requirePending2faAuth,
    async (req: AuthRequest, res) => {
      try {
        if (!req.pending2fa) {
          return res.status(401).json({ error: 'Desafio 2FA inválido.' });
        }
        const result = await sendAdmin2faEmailCodeInPostgres(req.pending2fa);
        if (!result.ok) {
          return res.status(result.status).json({ error: result.error });
        }
        return res.json({
          ok: true,
          maskedEmail: result.maskedEmail,
          delivered: result.delivered,
          devPreviewCode: result.devPreviewCode,
        });
      } catch (error) {
        console.error('Admin 2FA email OTP error:', error);
        return res.status(500).json({ error: 'Erro ao enviar código 2FA por e-mail.' });
      }
    }
  );

  // Admin 2FA Verify (TOTP, Email OTP, or Recovery Code -> returns verified admin sessionToken + db)
  app.post('/api/v1/admin/2fa/verify', requirePending2faAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.pending2fa) {
        return res.status(401).json({ error: 'Desafio 2FA inválido.' });
      }
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const rawMethod = typeof req.body?.method === 'string' ? req.body.method : 'totp';
      const method =
        rawMethod === 'email' || rawMethod === 'recovery' ? rawMethod : 'totp';
      if (!code.trim()) {
        return res.status(400).json({ error: 'Informe o código de verificação.' });
      }
      const result = await verifyAdmin2faInPostgres(req.pending2fa, { code, method });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      const deviceMeta = extractDeviceMeta(req);
      const refreshMeta = await issueDeviceRefreshSessionInPostgres({
        subjectType: 'staff',
        subjectId: result.staff.staffId,
        role: result.staff.role,
        staffId: req.pending2fa.staffId,
        email: result.staff.login,
        deviceName: deviceMeta.deviceName,
        platform: deviceMeta.platform,
      });
      return res.json({
        ...result,
        accessToken: result.sessionToken,
        refreshToken: refreshMeta.refreshToken,
      });
    } catch (error) {
      console.error('Admin 2FA verify error:', error);
      return res.status(500).json({ error: 'Erro ao validar verificação em 2 etapas.' });
    }
  });

  // Rotating Refresh Token endpoint
  app.post('/api/v1/auth/refresh', authRateLimiter, async (req, res) => {
    try {
      const refreshToken =
        typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
      const result = await rotateRefreshTokenInPostgres(refreshToken);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Refresh token error:', error);
      return res.status(500).json({ error: 'Erro ao renovar sessão.' });
    }
  });

  // Biometric unlock verification (validates refreshToken bound to biometric-enabled account)
  app.post('/api/v1/auth/biometric/verify', authRateLimiter, async (req, res) => {
    try {
      const refreshToken =
        typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
      const result = await rotateRefreshTokenInPostgres(refreshToken, {
        requireBiometricBound: true,
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Biometric verify error:', error);
      return res.status(500).json({ error: 'Erro na validação biométrica.' });
    }
  });

  // Revoke refresh session on logout
  app.post('/api/v1/auth/logout', async (req, res) => {
    try {
      const refreshToken =
        typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
      await revokeRefreshTokenInPostgres(refreshToken);
      return res.json({ ok: true });
    } catch (error) {
      console.error('Logout revoke error:', error);
      return res.status(500).json({ error: 'Erro ao encerrar sessão.' });
    }
  });

  // Fetch authenticated DB snapshot
  app.get('/api/v1/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const snapshot = await loadFullDatabaseFromPostgres(req.auth);
      return res.json({ ok: true, db: snapshot });
    } catch (error) {
      console.error('State GET error:', error);
      return res.status(500).json({ error: 'Erro ao carregar dados.' });
    }
  });

  // Persist authorized changes to Cloud SQL PostgreSQL
  app.put('/api/v1/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const nextDb = req.body?.db as AppDatabase | undefined;
      if (!nextDb || !nextDb.store || !nextDb.programRules) {
        return res.status(400).json({ error: 'Payload inválido.' });
      }
      if (!req.auth) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const updated = await persistAuthorizedStateToPostgres(nextDb, req.auth);
      return res.json({ ok: true, db: updated });
    } catch (error) {
      const status =
        typeof error === 'object' && error !== null && 'status' in error
          ? Number((error as { status?: number }).status)
          : 500;
      if (status === 400 && error instanceof Error) {
        return res.status(400).json({ error: error.message });
      }
      console.error('State PUT error:', error);
      return res.status(500).json({ error: 'Erro ao salvar alterações.' });
    }
  });

  // Reset demo data (requires authenticated admin or gerente)
  app.post('/api/v1/reset-demo', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      if (req.auth.role !== 'admin' && req.auth.role !== 'gerente') {
        return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
      }
      const snapshot = await resetDemoDataInPostgres(req.auth);
      return res.json({ ok: true, db: snapshot });
    } catch (error) {
      console.error('Reset demo error:', error);
      return res.status(500).json({ error: 'Erro ao restaurar dados de demonstração.' });
    }
  });

  // Direct client notifications REST + real-time SSE stream
  app.get('/api/v1/me/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.json({ ok: true, notifications: [] });
      }
      const items = await listNotificationsForAccountInPostgres(req.auth.accountId);
      return res.json({ ok: true, notifications: items });
    } catch (error) {
      console.error('Notifications GET error:', error);
      return res.status(500).json({ error: 'Erro ao listar notificações.' });
    }
  });

  app.post('/api/v1/me/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.json({ ok: true });
      }
      await markAllNotificationsReadInPostgres(req.auth.accountId);
      return res.json({ ok: true });
    } catch (error) {
      console.error('Notifications read-all error:', error);
      return res.status(500).json({ error: 'Erro ao marcar notificações como lidas.' });
    }
  });

  app.post(
    '/api/v1/me/notifications/:notificationId/read',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        if (!req.auth?.accountId) {
          return res.json({ ok: true });
        }
        await markNotificationReadInPostgres(
          req.auth.accountId,
          String(req.params.notificationId || '')
        );
        return res.json({ ok: true });
      } catch (error) {
        console.error('Notification mark read error:', error);
        return res.status(500).json({ error: 'Erro ao atualizar notificação.' });
      }
    }
  );

  app.get('/api/v1/me/notifications/stream', requireAuth, (req: AuthRequest, res) => {
    const accountId = req.auth?.accountId;
    if (!accountId) {
      return res.status(403).json({ error: 'Stream disponível apenas para contas de cliente.' });
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`event: ready\ndata: ${JSON.stringify({ ok: true, accountId })}\n\n`);

    const unsubscribe = subscribeAccountNotifications(accountId, (notif) => {
      res.write(`event: notification\ndata: ${JSON.stringify(notif)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // Register Android/iOS/Web push token for authenticated user (dual aliases)
  const handleRegisterPushToken = async (req: AuthRequest, res: express.Response) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(401).json({ error: 'Conta não autenticada para push.' });
      }
      const token = req.body?.token;
      if (!isValidPushToken(token)) {
        return res.status(400).json({ error: 'Token de notificação inválido.' });
      }
      const platform = normalizePushPlatform(req.body?.platform);
      await registerDevicePushTokenInPostgres(req.auth.accountId, token, platform);
      return res.json({ ok: true });
    } catch (error) {
      console.error('Push register error:', error);
      return res.status(500).json({ error: 'Erro ao registrar dispositivo para notificações.' });
    }
  };
  app.post('/api/v1/push/register', requireAuth, handleRegisterPushToken);
  app.post('/api/v1/me/push-tokens', requireAuth, handleRegisterPushToken);

  // Unregister FCM device token on logout
  app.delete('/api/v1/push/unregister', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(401).json({ error: 'Conta não autenticada.' });
      }
      const token = req.body?.token;
      if (!isValidPushToken(token)) {
        return res.status(400).json({ error: 'Token de notificação inválido.' });
      }
      await unregisterDevicePushTokenInPostgres(req.auth.accountId, token);
      return res.json({ ok: true });
    } catch (error) {
      console.error('Push unregister error:', error);
      return res.status(500).json({ error: 'Erro ao remover dispositivo das notificações.' });
    }
  });

  // Send Push Notification + In-App Alert (Admin / Gerente only)
  app.post('/api/v1/admin/push/send', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      if (req.auth.role !== 'admin' && req.auth.role !== 'gerente') {
        return res
          .status(403)
          .json({ error: 'Permissão restrita a gerentes e administradores.' });
      }
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const message =
        typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const rawCategory =
        typeof req.body?.category === 'string' ? req.body.category : 'bonus';
      const allowedCategories = new Set([
        'pontos',
        'resgate',
        'validade',
        'bonus',
        'sistema',
      ]);
      const category = (
        allowedCategories.has(rawCategory) ? rawCategory : 'bonus'
      ) as 'pontos' | 'resgate' | 'validade' | 'bonus' | 'sistema';
      const targetAccountId =
        typeof req.body?.targetAccountId === 'string' && req.body.targetAccountId.trim()
          ? req.body.targetAccountId.trim()
          : undefined;

      if (title.length < 3 || message.length < 5) {
        return res.status(400).json({
          error: 'Informe um título (mín. 3 letras) e uma mensagem (mín. 5 letras).',
        });
      }

      const result = await sendAdminPushNotificationInPostgres({
        title,
        message,
        category,
        targetAccountId,
        auth: req.auth,
      });

      return res.json(result);
    } catch (error) {
      console.error('Admin push send error:', error);
      return res.status(500).json({ error: 'Erro ao enviar notificação push.' });
    }
  });

  // ===========================================================================
  // CLIENT TRANSACTIONAL, SECURITY & LGPD ENDPOINTS (/api/v1/me/*)
  // ===========================================================================

  app.get('/api/v1/me/wallet', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const result = await getClientWalletInPostgres(req.auth.accountId);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result.wallet);
    } catch (error) {
      console.error('Client wallet error:', error);
      return res.status(500).json({ error: 'Erro ao carregar carteira.' });
    }
  });

  app.post('/api/v1/me/reservations', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const accountId = req.auth.accountId;
      const pointsToReserve = Number(req.body?.pointsToReserve || 0);
      const idem = await executeWithIdempotency<Record<string, unknown>>({
        rawKey: req.headers['idempotency-key'],
        scope: `me:reserve:${accountId}`,
        body: { pointsToReserve },
        handler: async () => {
          const result = await createClientReservationInPostgres(
            accountId,
            pointsToReserve
          );
          if (!result.ok) {
            return { status: result.status, body: { error: result.error } };
          }
          return {
            status: 201,
            body: { ok: true, reservation: result.reservation, db: result.db },
          };
        },
      });
      return res.status(idem.status).json(idem.body);
    } catch (error) {
      console.error('Create reservation error:', error);
      return res.status(500).json({ error: 'Erro ao reservar pontos.' });
    }
  });

  app.post(
    '/api/v1/me/reservations/:reservationId/cancel',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        if (!req.auth?.accountId) {
          return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
        }
        const result = await cancelClientReservationInPostgres(
          req.auth.accountId,
          String(req.params.reservationId || '')
        );
        if (!result.ok) {
          return res.status(result.status).json({ error: result.error });
        }
        return res.json({ ok: true, db: result.db });
      } catch (error) {
        console.error('Cancel reservation error:', error);
        return res.status(500).json({ error: 'Erro ao cancelar reserva.' });
      }
    }
  );

  app.get('/api/v1/me/ledger', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const type =
        typeof req.query.type === 'string' && req.query.type.trim()
          ? (req.query.type.trim() as LedgerEntryType)
          : undefined;
      const days =
        typeof req.query.days === 'string' ? Number(req.query.days) : undefined;
      const result = await listClientLedgerInPostgres(req.auth.accountId, {
        type,
        days: Number.isFinite(days) ? days : undefined,
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json({ ok: true, entries: result.entries });
    } catch (error) {
      console.error('Client ledger error:', error);
      return res.status(500).json({ error: 'Erro ao consultar extrato.' });
    }
  });

  app.get('/api/v1/me/lots/expiring', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const rawDays = Number(req.query.days || 30);
      const days = Number.isFinite(rawDays) && rawDays > 0 ? rawDays : 30;
      const result = await listClientExpiringLotsInPostgres(req.auth.accountId, days);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Expiring lots error:', error);
      return res.status(500).json({ error: 'Erro ao consultar lotes a vencer.' });
    }
  });

  app.get('/api/v1/me/referrals', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const result = await getClientReferralsInPostgres(req.auth.accountId);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Referrals GET error:', error);
      return res.status(500).json({ error: 'Erro ao consultar indicações.' });
    }
  });

  app.post('/api/v1/me/visit-ratings', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const stars = Number(req.body?.stars || 0);
      const result = await createVisitRatingInPostgres(req.auth.accountId, {
        saleId:
          typeof req.body?.saleId === 'string' ? req.body.saleId.trim() : undefined,
        cupomFiscal:
          typeof req.body?.cupomFiscal === 'string'
            ? req.body.cupomFiscal.trim()
            : undefined,
        stars,
        comment:
          typeof req.body?.comment === 'string' ? req.body.comment.trim() : '',
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.status(201).json(result);
    } catch (error) {
      console.error('Visit rating POST error:', error);
      return res.status(500).json({ error: 'Erro ao registrar avaliação.' });
    }
  });

  app.patch('/api/v1/me/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const result = await updateClientProfileInPostgres(req.auth.accountId, {
        nome: typeof req.body?.nome === 'string' ? req.body.nome : undefined,
        telefone:
          typeof req.body?.telefone === 'string' ? req.body.telefone : undefined,
        notificacoes: req.body?.notificacoes,
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Update profile error:', error);
      return res.status(500).json({ error: 'Erro ao atualizar perfil.' });
    }
  });

  app.post('/api/v1/me/avatar', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const avatarUrl =
        typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl : '';
      const result = await updateClientAvatarInPostgres(req.auth.accountId, avatarUrl);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Avatar upload error:', error);
      return res.status(500).json({ error: 'Erro ao salvar foto de perfil.' });
    }
  });

  app.post('/api/v1/me/password', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const result = await changeClientPasswordInPostgres(
        req.auth.accountId,
        String(req.body?.currentPassword || ''),
        String(req.body?.newPassword || '')
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json({ ok: true });
    } catch (error) {
      console.error('Change password error:', error);
      return res.status(500).json({ error: 'Erro ao alterar senha.' });
    }
  });

  app.patch('/api/v1/me/security/biometrics', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const result = await updateClientBiometricsInPostgres(
        req.auth.accountId,
        Boolean(req.body?.enabled)
      );
      return res.json(result);
    } catch (error) {
      console.error('Biometrics PATCH error:', error);
      return res.status(500).json({ error: 'Erro ao atualizar biometria.' });
    }
  });

  app.get('/api/v1/me/security/devices', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const result = await listClientDevicesInPostgres(req.auth.accountId);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Devices GET error:', error);
      return res.status(500).json({ error: 'Erro ao listar dispositivos.' });
    }
  });

  app.delete(
    '/api/v1/me/security/devices/:deviceId',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        if (!req.auth?.accountId) {
          return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
        }
        const result = await revokeClientDeviceInPostgres(
          req.auth.accountId,
          String(req.params.deviceId || '')
        );
        if (!result.ok) {
          return res.status(result.status).json({ error: result.error });
        }
        return res.json(result);
      } catch (error) {
        console.error('Device DELETE error:', error);
        return res.status(500).json({ error: 'Erro ao remover dispositivo.' });
      }
    }
  );

  app.get('/api/v1/me/lgpd/export', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const result = await exportClientLgpdDataInPostgres(req.auth.accountId);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json({ ok: true, exportData: result.data });
    } catch (error) {
      console.error('LGPD export error:', error);
      return res.status(500).json({ error: 'Erro ao exportar seus dados.' });
    }
  });

  app.post('/api/v1/me/lgpd/delete', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth?.accountId) {
        return res.status(403).json({ error: 'Acesso exclusivo para clientes.' });
      }
      const result = await deleteClientAccountLgpdInPostgres(req.auth.accountId);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json({ ok: true });
    } catch (error) {
      console.error('LGPD delete error:', error);
      return res.status(500).json({ error: 'Erro ao anonimizar conta.' });
    }
  });

  // ===========================================================================
  // STAFF / CASHIER OPERATIONS (/api/v1/staff/*)
  // ===========================================================================

  const isStaffRole = (role?: string) =>
    role === 'atendente' || role === 'gerente' || role === 'admin';
  const isManagerOrAdminRole = (role?: string) =>
    role === 'gerente' || role === 'admin';

  app.get('/api/v1/staff/customers/lookup', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isStaffRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita à equipe da loja.' });
      }
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const result = await lookupCustomerForStaffInPostgres(req.auth, q);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result.customer);
    } catch (error) {
      console.error('Staff lookup error:', error);
      return res.status(500).json({ error: 'Erro ao buscar cliente.' });
    }
  });

  app.post('/api/v1/staff/purchases', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isStaffRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita à equipe da loja.' });
      }
      const auth = req.auth;
      const body = {
        memberId: String(req.body?.memberId || ''),
        cupomFiscal: String(req.body?.cupomFiscal || ''),
        totalReais: Number(req.body?.totalReais || 0),
        pointsPaidReais: Number(req.body?.pointsPaidReais || 0),
      };
      const idem = await executeWithIdempotency<Record<string, unknown>>({
        rawKey: req.headers['idempotency-key'],
        scope: `staff:purchase:${auth.staffId || auth.uid || 'staff'}`,
        body,
        handler: async () => {
          const result = await registerStaffPurchaseInPostgres(auth, body);
          if (!result.ok) {
            return { status: result.status, body: { error: result.error } };
          }
          return { status: 201, body: result };
        },
      });
      return res.status(idem.status).json(idem.body);
    } catch (error) {
      console.error('Staff purchase error:', error);
      return res.status(500).json({ error: 'Erro ao lançar compra.' });
    }
  });

  app.post('/api/v1/staff/redemptions/confirm', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isStaffRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita à equipe da loja.' });
      }
      const auth = req.auth;
      const body = {
        reservationId:
          typeof req.body?.reservationId === 'string'
            ? req.body.reservationId
            : undefined,
        reservationCode:
          typeof req.body?.reservationCode === 'string'
            ? req.body.reservationCode
            : undefined,
        totalReais: Number(req.body?.totalReais || 0),
        cupomFiscal: String(req.body?.cupomFiscal || ''),
      };
      const idem = await executeWithIdempotency<Record<string, unknown>>({
        rawKey: req.headers['idempotency-key'],
        scope: `staff:redeem-confirm:${auth.staffId || auth.uid || 'staff'}`,
        body,
        handler: async () => {
          const result = await confirmStaffRedemptionInPostgres(auth, body);
          if (!result.ok) {
            return { status: result.status, body: { error: result.error } };
          }
          return { status: 200, body: result };
        },
      });
      return res.status(idem.status).json(idem.body);
    } catch (error) {
      console.error('Staff redemption confirm error:', error);
      return res.status(500).json({ error: 'Erro ao confirmar resgate.' });
    }
  });

  app.post('/api/v1/staff/redemptions/direct', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isStaffRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita à equipe da loja.' });
      }
      const auth = req.auth;
      const body = {
        memberId: String(req.body?.memberId || ''),
        pointsToUse: Number(req.body?.pointsToUse || 0),
        totalReais: Number(req.body?.totalReais || 0),
        cupomFiscal: String(req.body?.cupomFiscal || ''),
      };
      const idem = await executeWithIdempotency<Record<string, unknown>>({
        rawKey: req.headers['idempotency-key'],
        scope: `staff:redeem-direct:${auth.staffId || auth.uid || 'staff'}`,
        body,
        handler: async () => {
          const result = await directStaffRedemptionInPostgres(auth, body);
          if (!result.ok) {
            return { status: result.status, body: { error: result.error } };
          }
          return { status: 200, body: result };
        },
      });
      return res.status(idem.status).json(idem.body);
    } catch (error) {
      console.error('Staff direct redemption error:', error);
      return res.status(500).json({ error: 'Erro no resgate direto.' });
    }
  });

  app.post('/api/v1/staff/birthday-gift/confirm', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isStaffRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita à equipe da loja.' });
      }
      const auth = req.auth;
      const memberId = String(req.body?.memberId || '');
      const idem = await executeWithIdempotency<Record<string, unknown>>({
        rawKey: req.headers['idempotency-key'],
        scope: `staff:bday-gift:${auth.staffId || auth.uid || 'staff'}`,
        body: { memberId },
        handler: async () => {
          const result = await confirmBirthdayGiftInPostgres(auth, memberId);
          if (!result.ok) {
            return { status: result.status, body: { error: result.error } };
          }
          return { status: 200, body: result };
        },
      });
      return res.status(idem.status).json(idem.body);
    } catch (error) {
      console.error('Birthday gift confirm error:', error);
      return res.status(500).json({ error: 'Erro ao confirmar brinde de aniversário.' });
    }
  });

  app.post('/api/v1/staff/sales/:saleId/reverse', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res
          .status(403)
          .json({ error: 'Estorno de venda é restrito a Gerentes e Administradores.' });
      }
      const reason = String(req.body?.reason || '');
      const result = await reverseSaleInPostgres(
        req.auth,
        String(req.params.saleId || ''),
        reason
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Sale reversal error:', error);
      return res.status(500).json({ error: 'Erro ao estornar venda.' });
    }
  });

  app.get('/api/v1/staff/shift/operations', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isStaffRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita à equipe da loja.' });
      }
      const result = await getStaffShiftOperationsInPostgres(req.auth);
      return res.json(result);
    } catch (error) {
      console.error('Shift operations error:', error);
      return res.status(500).json({ error: 'Erro ao listar operações do turno.' });
    }
  });

  // ===========================================================================
  // EXTERNAL POS INTEGRATION (/api/v1/pos/* via X-POS-API-Key)
  // ===========================================================================

  app.post('/api/v1/pos/purchases', async (req, res) => {
    try {
      const apiKey =
        typeof req.headers['x-pos-api-key'] === 'string'
          ? req.headers['x-pos-api-key']
          : '';
      const posAuth = await authenticatePosApiKey(apiKey);
      if (!posAuth) {
        return res.status(401).json({ error: 'Chave de PDV inválida ou revogada.' });
      }
      const body = {
        memberId: String(req.body?.memberId || ''),
        cupomFiscal: String(req.body?.cupomFiscal || ''),
        totalReais: Number(req.body?.totalReais || 0),
        pointsPaidReais: Number(req.body?.pointsPaidReais || 0),
      };
      const authCtx: AuthRequest['auth'] = {
        source: 'session',
        role: 'atendente',
        staffId: posAuth.staffActor.staffId,
        email: posAuth.staffActor.login,
      };
      const idem = await executeWithIdempotency<Record<string, unknown>>({
        rawKey: req.headers['idempotency-key'],
        scope: `pos:purchase:${posAuth.keyRow.keyId}`,
        body,
        handler: async () => {
          const result = await registerStaffPurchaseInPostgres(
            authCtx,
            body,
            posAuth.staffActor
          );
          if (!result.ok) {
            return { status: result.status, body: { error: result.error } };
          }
          return {
            status: 201,
            body: {
              ok: true,
              sale: result.sale,
              pointsEarned: result.pointsEarned,
              doubleDayApplied: result.doubleDayApplied,
            },
          };
        },
      });
      return res.status(idem.status).json(idem.body);
    } catch (error) {
      console.error('POS purchase error:', error);
      return res.status(500).json({ error: 'Erro no processamento da compra via PDV.' });
    }
  });

  app.post('/api/v1/pos/redemptions/confirm', async (req, res) => {
    try {
      const apiKey =
        typeof req.headers['x-pos-api-key'] === 'string'
          ? req.headers['x-pos-api-key']
          : '';
      const posAuth = await authenticatePosApiKey(apiKey);
      if (!posAuth) {
        return res.status(401).json({ error: 'Chave de PDV inválida ou revogada.' });
      }
      const body = {
        reservationId:
          typeof req.body?.reservationId === 'string'
            ? req.body.reservationId
            : undefined,
        reservationCode:
          typeof req.body?.reservationCode === 'string'
            ? req.body.reservationCode
            : undefined,
        totalReais: Number(req.body?.totalReais || 0),
        cupomFiscal: String(req.body?.cupomFiscal || ''),
      };
      const authCtx: AuthRequest['auth'] = {
        source: 'session',
        role: 'atendente',
        staffId: posAuth.staffActor.staffId,
        email: posAuth.staffActor.login,
      };
      const idem = await executeWithIdempotency<Record<string, unknown>>({
        rawKey: req.headers['idempotency-key'],
        scope: `pos:redeem:${posAuth.keyRow.keyId}`,
        body,
        handler: async () => {
          const result = await confirmStaffRedemptionInPostgres(
            authCtx,
            body,
            posAuth.staffActor
          );
          if (!result.ok) {
            return { status: result.status, body: { error: result.error } };
          }
          return {
            status: 200,
            body: {
              ok: true,
              reservation: result.reservation,
              pointsEarned: result.pointsEarned,
            },
          };
        },
      });
      return res.status(idem.status).json(idem.body);
    } catch (error) {
      console.error('POS redemption error:', error);
      return res.status(500).json({ error: 'Erro ao confirmar resgate via PDV.' });
    }
  });

  // ===========================================================================
  // GRANULAR ADMIN ENDPOINTS (/api/v1/admin/* - 2FA-verified admin/gerente)
  // ===========================================================================

  app.get('/api/v1/admin/dashboard', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
      }
      const result = await getAdminDashboardInPostgres(req.auth);
      return res.json(result);
    } catch (error) {
      console.error('Admin dashboard error:', error);
      return res.status(500).json({ error: 'Erro ao carregar dashboard.' });
    }
  });

  app.put('/api/v1/admin/rules', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita a administradores.' });
      }
      const result = await updateAdminRulesInPostgres(
        req.auth,
        req.body as ProgramRules
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Admin rules PUT error:', error);
      return res.status(500).json({ error: 'Erro ao atualizar regras.' });
    }
  });

  app.put('/api/v1/admin/store', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
      }
      const result = await updateAdminStoreInPostgres(
        req.auth,
        req.body as StoreInfo
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Admin store PUT error:', error);
      return res.status(500).json({ error: 'Erro ao atualizar loja.' });
    }
  });

  app.get('/api/v1/admin/customers', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
      }
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const result = await listAdminCustomersInPostgres(req.auth, q);
      return res.json(result);
    } catch (error) {
      console.error('Admin customers GET error:', error);
      return res.status(500).json({ error: 'Erro ao listar clientes.' });
    }
  });

  app.post(
    '/api/v1/admin/customers/:memberId/adjust',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
          return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
        }
        const result = await adjustCustomerPointsInPostgres(req.auth, {
          memberId: String(req.params.memberId || ''),
          delta: Number(req.body?.delta || 0),
          reason: String(req.body?.reason || ''),
        });
        if (!result.ok) {
          return res.status(result.status).json({ error: result.error });
        }
        return res.json(result);
      } catch (error) {
        console.error('Admin adjust points error:', error);
        return res.status(500).json({ error: 'Erro ao ajustar pontos.' });
      }
    }
  );

  app.get('/api/v1/admin/staff', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
      }
      const result = await listAdminStaffInPostgres(req.auth);
      return res.json(result);
    } catch (error) {
      console.error('Admin staff GET error:', error);
      return res.status(500).json({ error: 'Erro ao listar equipe.' });
    }
  });

  app.post('/api/v1/admin/staff', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
      }
      const requestedRole = req.body?.role;
      const role: StaffRole =
        requestedRole === 'admin' && req.auth.role === 'admin'
          ? 'admin'
          : requestedRole === 'gerente'
            ? 'gerente'
            : 'atendente';
      const result = await createAdminStaffInPostgres(req.auth, {
        nome: String(req.body?.nome || ''),
        login: String(req.body?.login || ''),
        senha: String(req.body?.senha || ''),
        role,
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.status(201).json(result);
    } catch (error) {
      console.error('Admin staff POST error:', error);
      return res.status(500).json({ error: 'Erro ao cadastrar colaborador.' });
    }
  });

  app.patch('/api/v1/admin/staff/:staffId/toggle', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
      }
      const result = await toggleAdminStaffInPostgres(
        req.auth,
        String(req.params.staffId || '')
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Admin staff toggle error:', error);
      return res.status(500).json({ error: 'Erro ao alterar colaborador.' });
    }
  });

  app.post(
    '/api/v1/admin/staff/:staffId/reset-password',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
          return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
        }
        const result = await resetAdminStaffPasswordInPostgres(
          req.auth,
          String(req.params.staffId || ''),
          String(req.body?.newPassword || req.body?.senha || '')
        );
        if (!result.ok) {
          return res.status(result.status).json({ error: result.error });
        }
        return res.json(result);
      } catch (error) {
        console.error('Admin staff password reset error:', error);
        return res.status(500).json({ error: 'Erro ao redefinir senha do colaborador.' });
      }
    }
  );

  app.get('/api/v1/admin/campaigns', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita.' });
      }
      const result = await listAdminCampaignsInPostgres(req.auth);
      return res.json(result);
    } catch (error) {
      console.error('Admin campaigns GET error:', error);
      return res.status(500).json({ error: 'Erro ao listar campanhas.' });
    }
  });

  app.post('/api/v1/admin/campaigns', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita.' });
      }
      const result = await createAdminCampaignInPostgres(req.auth, {
        titulo: String(req.body?.titulo || ''),
        descricao: String(req.body?.descricao || ''),
        multiplicadorOuBonus: String(req.body?.multiplicadorOuBonus || ''),
        inicioIso: String(req.body?.inicioIso || new Date().toISOString()),
        fimIso: String(
          req.body?.fimIso || new Date(Date.now() + 7 * 86_400_000).toISOString()
        ),
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.status(201).json(result);
    } catch (error) {
      console.error('Admin campaigns POST error:', error);
      return res.status(500).json({ error: 'Erro ao criar campanha.' });
    }
  });

  app.patch(
    '/api/v1/admin/campaigns/:campaignId/toggle',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
          return res.status(403).json({ error: 'Permissão restrita.' });
        }
        const result = await toggleAdminCampaignInPostgres(
          req.auth,
          String(req.params.campaignId || '')
        );
        if (!result.ok) {
          return res.status(result.status).json({ error: result.error });
        }
        return res.json(result);
      } catch (error) {
        console.error('Admin campaign toggle error:', error);
        return res.status(500).json({ error: 'Erro ao alternar campanha.' });
      }
    }
  );

  app.get('/api/v1/admin/pos-keys', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita.' });
      }
      const result = await listAdminPosKeysInPostgres(req.auth);
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Admin POS keys GET error:', error);
      return res.status(500).json({ error: 'Erro ao listar chaves do PDV.' });
    }
  });

  app.post('/api/v1/admin/pos-keys', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita.' });
      }
      const result = await createAdminPosKeyInPostgres(
        req.auth,
        String(req.body?.nomeCaixa || '')
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.status(201).json(result);
    } catch (error) {
      console.error('Admin POS keys POST error:', error);
      return res.status(500).json({ error: 'Erro ao criar chave do PDV.' });
    }
  });

  app.post('/api/v1/admin/pos-keys/:keyId/rotate', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita.' });
      }
      const result = await rotateAdminPosKeyInPostgres(
        req.auth,
        String(req.params.keyId || '')
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Admin POS key rotate error:', error);
      return res.status(500).json({ error: 'Erro ao rotacionar chave do PDV.' });
    }
  });

  app.post('/api/v1/admin/pos-keys/:keyId/revoke', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita.' });
      }
      const result = await revokeAdminPosKeyInPostgres(
        req.auth,
        String(req.params.keyId || '')
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json(result);
    } catch (error) {
      console.error('Admin POS key revoke error:', error);
      return res.status(500).json({ error: 'Erro ao revogar chave do PDV.' });
    }
  });

  app.get('/api/v1/admin/audit-logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita.' });
      }
      const result = await listAdminAuditLogsInPostgres(req.auth, {
        action: typeof req.query.action === 'string' ? req.query.action : undefined,
        search: typeof req.query.q === 'string' ? req.query.q : undefined,
      });
      return res.json(result);
    } catch (error) {
      console.error('Admin audit logs error:', error);
      return res.status(500).json({ error: 'Erro ao carregar auditoria.' });
    }
  });

  app.get('/api/v1/admin/reports/:reportType.csv', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita.' });
      }
      const rawType = String(req.params.reportType || '');
      if (rawType !== 'clientes' && rawType !== 'vendas' && rawType !== 'auditoria') {
        return res.status(400).json({ error: 'Tipo de relatório CSV inválido.' });
      }
      const result = await exportAdminCsvReportInPostgres(req.auth, rawType);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="senhor-pao-${rawType}.csv"`
      );
      return res.send(result.csv);
    } catch (error) {
      console.error('Admin CSV export error:', error);
      return res.status(500).json({ error: 'Erro ao exportar relatório CSV.' });
    }
  });

  app.post('/api/v1/admin/jobs/run', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
      }
      const summary = await runHousekeepingJobsInPostgres();
      return res.json({ ok: true, summary });
    } catch (error) {
      console.error('Manual housekeeping run error:', error);
      return res.status(500).json({ error: 'Erro ao executar rotinas automáticas.' });
    }
  });

  app.get('/api/v1/admin/database/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.auth || !isManagerOrAdminRole(req.auth.role)) {
        return res.status(403).json({ error: 'Permissão restrita a gerentes e administradores.' });
      }
      const status = await testDatabaseConnection();
      return res.json({
        ...status,
        supabaseStorageConfigured: isSupabaseStorageConfigured(),
      });
    } catch (error) {
      console.error('Database status check error:', error);
      return res.status(500).json({ error: 'Erro ao verificar conexão com o banco de dados.' });
    }
  });

  if (enableVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });

    // Block /admin* BEFORE Vite middlewares so admin/index.html & /src/admin/* are never served by URL
    app.use(async (req, res, next) => {
      const pathname = req.path || '/';
      if (!isBlockedAdminPath(pathname)) {
        return next();
      }
      const acceptsHtml = req.headers.accept?.includes('text/html');
      if (!acceptsHtml || /\.[a-zA-Z0-9]{1,8}$/.test(pathname)) {
        return res.status(404).json({ error: 'Not Found' });
      }
      try {
        const fs = await import('fs/promises');
        const rawHtml = await fs.readFile(path.resolve(__dirname, 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        return res.status(404).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        return res.status(404).json({ error: 'Not Found' });
      }
    });

    app.use(vite.middlewares);

    // SPA fallback for client routes (e.g. /privacidade, /excluir-conta, /termos)
    app.get('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        return next();
      }
      const pathname = req.path || '/';
      if (/\.[a-zA-Z0-9]{1,8}$/.test(pathname) && !pathname.endsWith('.html')) {
        return res.status(404).end();
      }
      try {
        const fs = await import('fs/promises');
        const rawHtml = await fs.readFile(path.resolve(__dirname, 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const fs = await import('fs');
    const hasDistIndex = fs.existsSync(path.join(distDir, 'index.html'));

    // Never expose /admin, /admin/*, /admin.html, or paths ending in /admin via URL
    app.use((req, res, next) => {
      const pathname = req.path || '/';
      if (!isBlockedAdminPath(pathname)) {
        return next();
      }
      const acceptsHtml = req.headers.accept?.includes('text/html');
      if (hasDistIndex && acceptsHtml && !/\.[a-zA-Z0-9]{1,8}$/.test(pathname)) {
        return res.status(404).sendFile(path.join(distDir, 'index.html'));
      }
      return res.status(404).json({ error: 'Not Found' });
    });

    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
    }
    app.get('*', (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        return next();
      }
      if (!hasDistIndex) {
        return res.status(404).json({ error: 'Not Found' });
      }
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

async function startServer() {
  const app = await createServerApp();
  const stopJobs = startHousekeepingSchedule(60_000);
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Senhor Pao PAY server listening on http://0.0.0.0:${PORT}`);
  });
  server.on('close', () => {
    stopJobs();
  });
}

const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectEntry) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
