import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  onIdTokenChanged,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

// Keep Firebase ID token and server session token strictly in JS memory (never localStorage)
let inMemoryFirebaseIdToken: string | null = null;
let inMemorySessionToken: string | null = null;

onIdTokenChanged(auth, async (user: User | null) => {
  if (!user) {
    inMemoryFirebaseIdToken = null;
    return;
  }
  try {
    inMemoryFirebaseIdToken = await user.getIdToken();
  } catch {
    inMemoryFirebaseIdToken = null;
  }
});

export async function getActiveBearerToken(): Promise<string | null> {
  // Always prefer server-issued sessionToken (carries 2FA & account context)
  if (inMemorySessionToken) {
    return inMemorySessionToken;
  }
  if (auth.currentUser) {
    try {
      const fresh = await auth.currentUser.getIdToken();
      inMemoryFirebaseIdToken = fresh;
      return fresh;
    } catch {
      return inMemoryFirebaseIdToken;
    }
  }
  return inMemoryFirebaseIdToken;
}

export function setInMemorySessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export function getInMemorySessionToken(): string | null {
  return inMemorySessionToken;
}

export async function signInWithGooglePopup(): Promise<
  | { redirected: false; user: User; idToken: string }
  | { redirected: true }
> {
  try {
    const credential = await signInWithPopup(auth, googleAuthProvider);
    const idToken = await credential.user.getIdToken(true);
    inMemoryFirebaseIdToken = idToken;
    return { redirected: false, user: credential.user, idToken };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code)
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleAuthProvider);
      return { redirected: true };
    }
    throw err;
  }
}

export async function consumeGoogleRedirectResult(): Promise<{
  user: User;
  idToken: string;
} | null> {
  const result = await getRedirectResult(auth);
  if (!result?.user) return null;
  const idToken = await result.user.getIdToken(true);
  inMemoryFirebaseIdToken = idToken;
  return { user: result.user, idToken };
}

export async function signOutFirebase(): Promise<void> {
  inMemoryFirebaseIdToken = null;
  inMemorySessionToken = null;
  try {
    await signOut(auth);
  } catch {
    // ignore sign-out errors if user was not signed in via Firebase
  }
}
