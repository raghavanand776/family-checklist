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