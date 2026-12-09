<!--
  File:    README.md
  Author:  Raghav Anand
  Created: 2026-12-07 | Updated: 2026-12-08 (Week 1 complete) 
  Last updated: Dec 9, 2026
  Purpose: Project overview for GitHub.
-->

# Family Checklist

A free, shared checklist app for my family: groceries, packing, chores. It installs on iPhone and Android like a native app and **works offline**, with no app store and no fees.

**Live app:** https://family-checklist.raghav-anand776.workers.dev

| Installed on iPhone | The app |
|---|---|
| <img src="docs/screenshots/home-screen.png" width="260" alt="Family Checklist icon on an iPhone home screen"> | <img src="docs/screenshots/checklist.png" width="260" alt="Family Checklist app showing a grocery list"> |

## Why I built it
My family keeps lists in texts, notes and our heads. Someone at the store doesn't know what someone at home just ran out of. I wanted one simple list that works everywhere, including in a store aisle with no signal, at zero cost.

## Features
- **Several lists:** Groceries, Packing, Chores, plus any you create
- **Free-form items:** type anything, or paste several at once (`milk, eggs, bread`)
- **Tick, edit, delete,** and clear all ticked items in one tap
- **Works offline:** a service worker caches the app; lists are saved on the device
- **Installs to the home screen:** opens full-screen with its own icon
- **Light and dark mode:** follows the phone's setting

## How it works
- **React + Vite** front end, mobile-first
- **Progressive Web App (PWA):** web manifest + service worker via `vite-plugin-pwa`
- **On-device storage:** `localStorage`, with a migration from the original single-list format to multiple lists
- **Hosting:** Cloudflare Workers (static assets), free tier; every `git push` to `main` redeploys automatically

## Testing
I ran 11 break-it tests on an iPhone. All passed:
- very long items, long words with no spaces, emoji-only items
- blank and comma-only input (ignored)
- HTML input like `<b>bold</b>` shown as plain text (React's built-in XSS protection)
- 40 items pasted at once, landscape mode, leaving the app mid-edit
- airplane mode: the app opens and saves with no network

## Install it
- **iPhone:** open the link in Safari → Share → **Add to Home Screen**
- **Android:** open the link in Chrome → menu → **Install app** / **Add to Home screen**

## Known limitations
- **Each device keeps its own lists** for now. Family sync is next (see Roadmap).
- **Private Browsing erases the lists** when the browser closes, by design. Use the installed app or a normal browser tab.

## Run it locally
```bash
npm install
npm run dev      # development server at http://localhost:5173
npm run build    # production build in dist/
npm run preview  # test the production build (offline mode works here)
```

## Roadmap
- [x] Week 1: lists, offline, installable, live on the web
- [ ] Week 2: family sharing; lists sync across everyone's phones
- [ ] Publish native versions to the Apple App Store and Google Play

## Author
Raghav Anand · [raghavanand.us](https://raghavanand.us)