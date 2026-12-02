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

export const firebaseApp = missingConfig.length
  ? null
  : (getApps().length ? getApp() : initializeApp(firebaseConfig));

const useDebugAppCheck = import.meta.env.DEV && import.meta.env.VITE_FIREBASE_APP_CHECK_DEBUG === 'true';

function requireFirebaseApp() {
  if (!firebaseApp) {
    throw new Error(`Firebase não configurado. Faltam: ${missingConfig.join(', ')}. Configure .env.local para usar a leitura por IA.`);
  }
  return firebaseApp;
}

let appCheckPromise;
export async function initializeAppCheck() {
  const app = requireFirebaseApp();
  if (useDebugAppCheck) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }
  const siteKey = import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY;
  if (!siteKey && !useDebugAppCheck) {
    if (import.meta.env.PROD) {
      throw new Error('Proteção App Check ainda não configurada. Cadastre uma chave reCAPTCHA Enterprise nas configurações do app.');
    }
    throw new Error('App Check precisa estar configurado para usar a IA. Em desenvolvimento, defina VITE_FIREBASE_APP_CHECK_DEBUG=true e registre o token de depuração no Firebase Console.');
  }
  if (!appCheckPromise) {
    appCheckPromise = import('firebase/app-check').then(({ initializeAppCheck, ReCaptchaEnterpriseProvider }) =>
      initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(siteKey),
        isTokenAutoRefreshEnabled: true,
      })
    );
  }
  return appCheckPromise;
}

export async function getFirebaseAuth() {
  const { getAuth } = await import('firebase/auth');
  return getAuth(requireFirebaseApp());
}

export async function getFirebaseFirestore() {
  const { getFirestore } = await import('firebase/firestore');
  return getFirestore(requireFirebaseApp());
}

export async function getFirebaseStorage() {
  const { getStorage } = await import('firebase/storage');
  return getStorage(requireFirebaseApp());
}

export async function getFirebaseAI() {
  await initializeAppCheck();
  const { getAI, GoogleAIBackend } = await import('firebase/ai');
  return getAI(requireFirebaseApp(), { backend: new GoogleAIBackend() });
}

export async function initializeAnalyticsIfSupported() {
  if (!firebaseApp || !firebaseConfig.measurementId) return null;
  const { getAnalytics, isSupported } = await import('firebase/analytics');
  if (!(await isSupported())) return null;
  return getAnalytics(firebaseApp);
}
