import fs from 'fs';
import {
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

function loadServiceAccountFromEnv(): ServiceAccount | null {
  const inlineRaw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (inlineRaw) {
    try {
      const jsonStr = inlineRaw.startsWith('{')
        ? inlineRaw
        : Buffer.from(inlineRaw, 'base64').toString('utf8');
      return JSON.parse(jsonStr) as ServiceAccount;
    } catch (err) {
      console.warn('Invalid FIREBASE_SERVICE_ACCOUNT JSON/base64:', err);
    }
  }

  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (credPath && fs.existsSync(credPath)) {
    try {
      return JSON.parse(fs.readFileSync(credPath, 'utf8')) as ServiceAccount;
    } catch (err) {
      console.warn('Could not parse GOOGLE_APPLICATION_CREDENTIALS file:', err);
    }
  }

  return null;
}

const resolvedServiceAccount = loadServiceAccountFromEnv();

export function hasFirebaseAdminCredentials(): boolean {
  if (resolvedServiceAccount) return true;
  if (process.env.K_SERVICE || process.env.GOOGLE_CLOUD_PROJECT) return true;
  return false;
}

const adminApp: App =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp(
        resolvedServiceAccount
          ? {
              credential: cert(resolvedServiceAccount),
              projectId: firebaseConfig.projectId,
            }
          : {
              projectId: firebaseConfig.projectId,
            }
      );

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const adminAuth = getAuth(adminApp);
export const adminMessaging = getMessaging(adminApp);
