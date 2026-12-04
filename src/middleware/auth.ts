import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';
import { verifySessionToken, type SessionTokenPayload } from '../lib/password.ts';

export interface ResolvedAuthContext {
  source: 'firebase' | 'session';
  uid?: string;
  email?: string;
  role: 'cliente' | 'atendente' | 'gerente' | 'admin';
  accountId?: string;
  memberId?: string;
  staffId?: string;
  twoFactorVerified?: boolean;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  auth?: ResolvedAuthContext;
  pending2fa?: SessionTokenPayload;
}

function isPrivilegedAdminRole(role: ResolvedAuthContext['role']): boolean {
  return role === 'admin' || role === 'gerente';
}

async function resolveAuthFromHeader(
  authHeader?: string
): Promise<{ user?: DecodedIdToken; auth: ResolvedAuthContext } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  // 1. Custom signed session token (2 dot-separated base64url parts)
  const parts = token.split('.');
  if (parts.length === 2) {
    const session = verifySessionToken(token);
    if (!session || session.pending2fa) {
      return null;
    }
    return {
      auth: {
        source: 'session',
        uid: session.firebaseUid,
        role: session.role,
        accountId: session.accountId,
        memberId: session.memberId,
        staffId: session.staffId,
        email: session.email,
        twoFactorVerified: Boolean(session.twoFactorVerified),
      },
    };
  }

  // 2. Firebase Auth ID Token (3-part JWT)
  // Note: If the Firebase user is an admin/gerente, twoFactorVerified remains false
  // until they complete the /api/v1/admin/2fa/verify challenge and swap to a 2FA-verified session token.
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const dbUser = await getOrCreateUser(
      decoded.uid,
      decoded.email || `${decoded.uid}@firebase.local`,
      decoded.name || null
    );
    const role = (
      dbUser?.role === 'admin' ||
      dbUser?.role === 'gerente' ||
      dbUser?.role === 'atendente'
        ? dbUser.role
        : 'cliente'
    ) as ResolvedAuthContext['role'];

    return {
      user: decoded,
      auth: {
        source: 'firebase',
        uid: decoded.uid,
        email: decoded.email,
        role,
        accountId: dbUser?.accountId || undefined,
        twoFactorVerified: false,
      },
    };
  } catch {
    return null;
  }
}

export const requireFirebaseAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const resolved = await resolveAuthFromHeader(req.headers.authorization);
  if (!resolved) {
    return res.status(401).json({ error: 'Unauthorized: Valid token required' });
  }
  if (isPrivilegedAdminRole(resolved.auth.role) && !resolved.auth.twoFactorVerified) {
    return res.status(403).json({
      error: 'Verificação em 2 etapas obrigatória para administradores.',
      code: 'ADMIN_2FA_REQUIRED',
    });
  }
  req.user = resolved.user;
  req.auth = resolved.auth;
  next();
};

export const requirePending2faAuth = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token 2FA pendente ausente.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload || (!payload.pending2fa && !payload.twoFactorVerified)) {
    return res.status(401).json({ error: 'Sessão 2FA inválida ou expirada. Faça login novamente.' });
  }
  if (!isPrivilegedAdminRole(payload.role)) {
    return res.status(403).json({ error: 'Acesso restrito à administração.' });
  }
  req.pending2fa = payload;
  next();
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const resolved = await resolveAuthFromHeader(req.headers.authorization);
  if (resolved) {
    // Do not grant privileged admin data on bootstrap unless 2FA is verified
    if (isPrivilegedAdminRole(resolved.auth.role) && !resolved.auth.twoFactorVerified) {
      next();
      return;
    }
    req.user = resolved.user;
    req.auth = resolved.auth;
  }
  next();
};
