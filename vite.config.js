/*
 * File:    vite.config.js
 * Author:  Raghav Anand
 * Created: 2026-12-07 (Vite starter); updated 2026-12-07 for Day 5
 * Updated: 2026-12-15 (offline cache leaves /__/ sign-in pages alone)
 * Purpose: Vite build settings for Family Checklist.
 *          Day 5: adds vite-plugin-pwa, which generates
 *            1) the web app manifest (name, icons, colors), and
 *            2) a service worker that caches the app for offline use.
 */

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
// The PWA plugin we installed with npm install -D vite-plugin-pwa
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    // React support (from the Vite starter).
    react(),

    // PWA support.
    VitePWA({
      // When you publish a new version, phones pick it up automatically
      // the next time the app is opened (no "update" button needed).
      registerType: 'autoUpdate',

      // Extra files from public/ to save for offline use.
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],

      // The manifest: what the phone shows when you install the app.
      manifest: {
        name: 'Family Checklist',          // full name (install screen)
        short_name: 'Checklist',           // name under the home-screen icon
        description: 'Shared checklists for the family: groceries, packing, chores.',
        theme_color: '#646cff',            // color of the phone's top bar
        background_color: '#16171d',       // splash screen color while opening
        display: 'standalone',             // full screen, no browser address bar
        start_url: '/',                    // page to open from the icon
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',           // Android may crop this one into a circle
          },
        ],
      },

      // NEW (12/15): settings for the service worker (made by a tool called Workbox).
      workbox: {
        // Addresses starting with /__/ are Firebase's sign-in helper pages, which
        // our Cloudflare Worker passes through to Firebase. The offline cache must
        // NOT answer those with the app, or sign-in breaks. This list says "skip these".
        // /^\/__\// is a pattern that means "starts with /__/".
        navigateFallbackDenylist: [/^\/__\//],
      },
    }),
  ],
})
