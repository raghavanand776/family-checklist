/*
 * File: src/firebase.js
 * Author: Raghav Anand
 * Created: 2026-12-09
 * Updated: 2026-12-15 (always show Google's account picker at sign-in)
 * Purpose: Connects Family Checklist to Firebase.
 *          Sets up Google sign-in (Auth) and the database (Firestore)
 *          once, so any other file can import them.
 */

// initializeApp: starts Firebase using our project's config.
import { initializeApp } from 'firebase/app'

// getAuth: the sign-in service.
// GoogleAuthProvider: tells Firebase we want "Sign in with Google".
import { getAuth, GoogleAuthProvider } from 'firebase/auth'

// initializeFirestore: starts the database with our own settings.
// persistentLocalCache: keeps a copy of family data on this device,
//   so the app works offline and syncs when the connection is back.
// persistentMultipleTabManager: lets several open tabs share that copy safely.
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

// Read the six values from .env.local (on Cloudflare: the build variables).
// Vite swaps each import.meta.env.VITE_... with the real value when it builds the app.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

// Safety check: if a value is missing, print a clear message
// in the browser console instead of a confusing error later.
if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  console.error('Firebase config missing. Check .env.local (values must start with VITE_).')
}

// Start Firebase with our config. This happens once when the app loads.
const app = initializeApp(firebaseConfig)

// Export the services so other files can import them:
// auth     → who is signed in, sign in, sign out
// provider → the "Google" sign-in option
// db       → the Firestore database, with an offline copy on this device
export const auth = getAuth(app)
export const provider = new GoogleAuthProvider()

// NEW (12/15): always show Google's account picker, even if Google remembers
// an account. Useful when you have several Gmail accounts on one device.
// 'select_account' is Google's own setting; Firebase passes it straight to Google.
provider.setCustomParameters({ prompt: 'select_account' })

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
})
