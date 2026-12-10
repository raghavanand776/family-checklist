/*
 * File: src/firebase.js
 * Author: Raghav Anand
 * Created: 2026-12-09
 * Purpose: Connects Family Checklist to Firebase.
 *          Sets up Google sign-in (Auth) and the database (Firestore)
 *          once, so any other file can import them.
 */

// initializeApp: starts Firebase using our project's config.
import { initializeApp } from 'firebase/app'

// getAuth: the sign-in service.
// GoogleAuthProvider: tells Firebase we want "Sign in with Google".
import { getAuth, GoogleAuthProvider } from 'firebase/auth'

// getFirestore: the database service (we start using it next session).
import { getFirestore } from 'firebase/firestore'

// Read the six values from .env.local.
// Vite swaps each import.meta.env.VITE_... with the real value when it builds the app.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

// Safety check: if .env.local is missing or a value is blank,
// print a clear message in the browser console instead of a confusing error later.
if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  console.error('Firebase config missing. Check .env.local (values must start with VITE_).')
}

// Start Firebase with our config. This happens once when the app loads.
const app = initializeApp(firebaseConfig)

// Export the services so App.jsx can import them:
// auth     → who is signed in, sign in, sign out
// provider → the "Google" sign-in option
// db       → the Firestore database
export const auth = getAuth(app)
export const provider = new GoogleAuthProvider()
export const db = getFirestore(app)
