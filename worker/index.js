/*
 * File:    worker/index.js
 * Author:  Raghav Anand
 * Created: 2026-12-15
 * Purpose: The Cloudflare Worker in front of Family Checklist.
 *          1. Requests for /__/... (Firebase's sign-in helper pages) are passed
 *             through to family-checklist-web.firebaseapp.com, so Google sign-in
 *             runs on OUR domain. This fixes "missing initial state" on iPhone,
 *             where Safari blocks storage shared with a different domain.
 *             (Firebase docs: "Best practices for using signInWithRedirect on
 *             browsers that block third-party storage access", Option 3.)
 *          2. Everything else is served from the built app (the dist folder).
 */

// Where Firebase hosts its sign-in helper pages for our project.
const FIREBASE_HOST = 'https://family-checklist-web.firebaseapp.com'

export default {
  // Cloudflare calls fetch() for every request that isn't a file in dist.
  // env.ASSETS is our built app (set up in wrangler.jsonc).
  async fetch(request, env) {
    const url = new URL(request.url)

    // 1. Firebase helper pages: /__/auth/handler, /__/auth/iframe, /__/firebase/init.json ...
    if (url.pathname.startsWith('/__/')) {
      // Same path and query, but on Firebase's domain.
      const target = new URL(url.pathname + url.search, FIREBASE_HOST)

      // Copy the original request (method, headers, body) to the new address.
      // redirect: 'manual' hands any redirect (e.g. to Google's login page)
      // back to the browser, instead of the Worker following it itself.
      return fetch(
        new Request(target, {
          method: request.method,
          headers: request.headers,
          body: request.body,
          redirect: 'manual',
        })
      )
    }

    // 2. Anything else: serve it from the built app.
    return env.ASSETS.fetch(request)
  },
}