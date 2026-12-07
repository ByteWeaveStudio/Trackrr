import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

export const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true'

// Firebase web config is public by design: it ships in the bundle to every
// visitor. Access is controlled by firestore.rules, the Auth authorized domains
// and the API key's HTTP-referrer restriction, not by hiding these values.
// VITE_FIREBASE_* env vars can override them (e.g. a staging project).
const TRACKRR = {
  apiKey: 'AIzaSyCg0LSg4FqqJ8wOQMvDWt1JvUH-yPKCN0o',
  authDomain: 'trackrr-48080.firebaseapp.com',
  projectId: 'trackrr-48080',
  storageBucket: 'trackrr-48080.firebasestorage.app',
  appId: '1:870790812737:web:0beacff364b8c3c9bda2c0',
}

const env = import.meta.env

export const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || TRACKRR.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || TRACKRR.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || TRACKRR.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || TRACKRR.storageBucket,
  appId: env.VITE_FIREBASE_APP_ID || TRACKRR.appId,
})

export const auth = getAuth(app)

// Persistent cache in real environments makes reloads instant; emulator data is
// wiped often, so keep that cache in memory to avoid stale ghosts.
export const db = initializeFirestore(app, {
  localCache: useEmulators
    ? memoryLocalCache()
    : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
