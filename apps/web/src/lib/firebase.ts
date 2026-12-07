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

const env = import.meta.env
const projectId = env.VITE_FIREBASE_PROJECT_ID || 'trackrr-48080'

export const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'emulator-api-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
  projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
  appId: env.VITE_FIREBASE_APP_ID,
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
