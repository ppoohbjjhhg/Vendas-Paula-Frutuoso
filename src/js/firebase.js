import { getApp, getApps, initializeApp } from 'firebase/app';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

const requiredConfig = ['apiKey', 'authDomain', 'projectId', 'appId'];
const missingConfig = requiredConfig.filter((key) => !firebaseConfig[key]);

if (missingConfig.length) {
  throw new Error(`Configuração Firebase ausente: ${missingConfig.join(', ')}. Confira o arquivo .env.local.`);
}

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

let appCheckPromise;
export async function initializeAppCheck() {
  const siteKey = import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY;
  if (!siteKey) {
    if (import.meta.env.PROD) {
      throw new Error('Proteção App Check ainda não configurada. Cadastre a chave reCAPTCHA nas configurações do app.');
    }
    console.warn('Firebase App Check sem chave: configure reCAPTCHA antes de publicar.');
    return null;
  }
  if (!appCheckPromise) {
    appCheckPromise = import('firebase/app-check').then(({ initializeAppCheck, ReCaptchaV3Provider }) =>
      initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaV3Provider(siteKey),
        isTokenAutoRefreshEnabled: true,
      })
    );
  }
  return appCheckPromise;
}

export async function getFirebaseAuth() {
  const { getAuth } = await import('firebase/auth');
  return getAuth(firebaseApp);
}

export async function getFirebaseFirestore() {
  const { getFirestore } = await import('firebase/firestore');
  return getFirestore(firebaseApp);
}

export async function getFirebaseStorage() {
  const { getStorage } = await import('firebase/storage');
  return getStorage(firebaseApp);
}

export async function getFirebaseAI() {
  await initializeAppCheck();
  const { getAI, GoogleAIBackend } = await import('firebase/ai');
  return getAI(firebaseApp, { backend: new GoogleAIBackend() });
}

export async function initializeAnalyticsIfSupported() {
  if (!firebaseConfig.measurementId) return null;
  const { getAnalytics, isSupported } = await import('firebase/analytics');
  if (!(await isSupported())) return null;
  return getAnalytics(firebaseApp);
}
