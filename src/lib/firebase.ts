import { getAccessToken, setAccessToken } from './driveToken';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { initializeFirestore, memoryLocalCache } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);

export const FIRESTORE_DATABASE_ID = '(default)';

// Initialize Firestore on the default database with memoryLocalCache
export const db = initializeFirestore(
  app,
  {
    localCache: memoryLocalCache(),
  }
);

export const ALLOWED_EMAIL = 'matheusreiserm@gmail.com';

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/drive.file');

// Força a exibição da tela de consentimento para incluir escopos adicionais (Google Drive)
googleProvider.setCustomParameters({
  prompt: 'consent',
  login_hint: ALLOWED_EMAIL,
});

export { getAccessToken, setAccessToken } from './driveToken';

const LOGOUT_STORAGE_KEYS = [
  'controle_leituras_cache_v5',
  'controle_leituras_cache_v5_sem_fichamentos',
  'controle_leituras_cache_v5_migration_source',
  'leituras_last_drive_backup_at',
];

export const loginWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (result.user.email?.toLowerCase() !== ALLOWED_EMAIL.toLowerCase()) {
      await signOut(auth);
      setAccessToken(null);
      throw new Error(`Conta não autorizada. Entre com ${ALLOWED_EMAIL}.`);
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setAccessToken(credential.accessToken);
    }
    return { user: result.user, accessToken: credential?.accessToken || getAccessToken() };
  } catch (error: any) {
    if (error?.code !== 'auth/popup-closed-by-user' && error?.code !== 'auth/cancelled-popup-request') {
      console.warn('Error signing in with Google:', error);
    }
    throw error;
  }
};

export const logout = async () => {
  try {
    try {
      if (typeof localStorage !== 'undefined') {
        for (const key of LOGOUT_STORAGE_KEYS) {
          localStorage.removeItem(key);
        }
        const prefixedKeys: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (
            key &&
            (key.startsWith('reading_backup_folder_') ||
              key.startsWith('reading_covers_folder_'))
          ) {
            prefixedKeys.push(key);
          }
        }
        for (const key of prefixedKeys) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      /* Storage cleanup is optional when unavailable. */
    }
    setAccessToken(null);
    await signOut(auth);
  } catch (error) {
    console.error('Error signing out:', error);
  }
};
