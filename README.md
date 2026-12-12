<!--
  File:    README.md
  Author:  Raghav Anand
  Created: 2026-12-07
  Updated: 2026-12-12 (live family sync with Firebase)
-->

# Family Checklist

A free, installable checklist app for my family. Groceries, packing, chores: make a list on one phone, and everyone in the family sees it update live on theirs. It works offline too.

**Live app:** https://family-checklist.raghav-anand776.workers.dev

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/home-screen.png" width="260" alt="Family Checklist icon on an iPhone home screen"><br>Installed on the home screen</td>
    <td align="center"><img src="docs/screenshots/checklist.png" width="260" alt="A checklist with ticked and unticked items"><br>A shared list</td>
  </tr>
</table>

## Why I built it

My family uses a free grocery app, but I wanted something simple that we own, that works on both iPhone and Android, and that I could build end to end as a hands-on project: product requirements, frontend, backend, security, hosting and testing.

## Features

- **Several lists:** Groceries, Packing, a store run. Create, switch, rename (tap the active tab) and delete lists.
- **Fast item entry:** type `milk, eggs, beans` to add three items at once.
- **Tick, edit, delete:** tap an item to edit it; clear all ticked items in one tap.
- **Live family sync:** sign in with Google and the family's lists update on every phone within a second or two.
- **Works offline:** changes made with no signal are saved on the phone and sync when the connection is back.
- **Family-only access:** only approved family Google accounts can read or write the lists. Anyone else who signs in sees nothing.
- **Installable:** add it to the home screen on iPhone or Android, and it opens like an app.
- **Works signed out too:** lists stay on that device until you sign in.
- **Light and dark mode,** following the phone's setting.

## How it works

| Piece | What it does |
|---|---|
| **React + Vite** | The app's screens and logic (`src/App.jsx`). |
| **PWA** (vite-plugin-pwa) | App manifest, icons and a service worker, so the app installs and loads offline. |
| **Firebase Authentication** | "Sign in with Google". |
| **Cloud Firestore** | The family's lists and items, with live updates (`onSnapshot`). |
| **Firestore offline cache** | A copy of the family's data on each device; offline edits sync later. |
| **Firestore security rules** | Only allowlisted family emails (verified by Google) can read or write. |
| **Cloudflare Workers** | Hosts the built app. Every push to `main` builds and deploys automatically. |

All Firestore reads and writes live in one file, `src/cloud.js`, so `App.jsx` never talks to the database directly.

**Data shape in Firestore:**

```
families/
  {familyId}/
    lists/
      {listId}            name, createdAt
        items/
          {itemId}        text, done, createdAt
```

Each item is its own document, so two people ticking different items at the same moment never overwrite each other.

**First sign-in on a device:** if the family has no lists in the cloud yet, the app copies that device's lists up once, so nothing is lost. It asks the server, not the offline copy, so it can't upload duplicates.

## Testing

Tested by hand on a Mac (Brave, Chrome) and an iPhone (installed from the home screen):

1. Add one item, and several at once with commas.
2. Tick, untick, edit and delete items; clear ticked.
3. Create, rename, switch and delete lists.
4. Close and reopen the app: lists are still there.
5. Signed out: lists stay on the device only.
6. Sign in with Google on Mac and iPhone; stay signed in after a refresh; sign out and back in.
7. Two family accounts in two browsers side by side: a change in one shows in the other within seconds.
8. Offline (DevTools Offline and iPhone airplane mode): edits still work, and sync when back online.
9. Security rules (Firebase Rules Playground): signed out = denied, family email = allowed, a signed-in stranger = denied.
10. The installed app still opens with no connection.

## Install it

1. Open the live link on your phone.
2. **iPhone (Safari):** tap Share → **Add to Home Screen**. (On newer iOS it may be under the ⋯ button.)
3. **Android (Chrome):** tap the ⋮ menu → **Add to Home screen** or **Install app**.
4. Open it from the home-screen icon and sign in with your Google account.

Only family accounts on the allowlist can see the shared lists.

## Known limitations

- **Signed out, lists stay on the device.** Once you sign in, changes go to the family's cloud lists. Signing out later shows the device lists as they were before you signed in.
- **One family per deployment.** The family ID and the allowed emails are set by the developer.
- **Safari Private Browsing** erases device lists when the tab closes. Use normal Safari or the installed app.
- **No App Check yet** (Firebase's abuse protection). Planned before wider sharing.

## Run it locally

You need Node.js and a Firebase project with Google sign-in and Firestore turned on.

```bash
git clone https://github.com/raghavanand776/family-checklist.git
cd family-checklist
npm install
```

Create a file named `.env.local` in the top-level folder with your own Firebase web config (Firebase console → Project settings → Your apps). Git ignores this file:

```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

Then start it:

```bash
npm run dev
```

Open the address it prints (usually http://localhost:5173). For the deployed app, the same six values are set as build variables in Cloudflare.

## Roadmap

- [x] Week 1: single list → multiple lists, saved on the device, installable PWA
- [x] Hosting on Cloudflare with automatic deploys
- [x] Rename lists
- [x] Google sign-in
- [x] Family-only Firestore security rules
- [x] Live family sync with offline support
- [ ] Firebase App Check (abuse protection)
- [ ] Polish: sign-in bar styling, show who added an item
- [ ] Publish to the Apple App Store and Google Play (Capacitor)

## Author

**Raghav Anand**, built as a hands-on project to learn modern web, mobile and cloud development end to end.

_Last updated: Dec 12, 2026_