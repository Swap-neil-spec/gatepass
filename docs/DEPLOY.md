# Deploy

The public hosts are `https://usegatepass.com`, `https://signup.usegatepass.com`, and `https://verify.usegatepass.com`. Approve is `https://usegatepass.com/approve/`. This file does not create the sites and does not change DNS. Do not paste a localhost address into an application as if it were hosted.

The host is Netlify. `apps/signup/vercel.json` and `apps/verify/vercel.json` are leftover project files. They are not the path.

## Apex

`apps/www` is the page for `usegatepass.com`. Site id prefix `fb244c21`. Base directory `apps/www`, publish `dist`. Node `22.23.5` is pinned in `apps/www/netlify.toml` and `apps/www/.node-version`.

```bash
npm install
npm run build -w @gatepass/www
```

That typechecks the site, builds it, builds Approve for `/approve/`, and stages `apps/www/dist/approve`.

The apex bundles the shared waitlist function through `apps/www/netlify/functions/waitlist.ts`, which re-exports `apps/signup/netlify/functions/waitlist.ts`. This keeps the functions directory inside `apps/www`, as the Netlify CLI requires.

From `apps/www`, check the local build without deploying:

```bash
netlify build --offline
netlify functions:build --src netlify/functions --functions /tmp/gatepass-functions
```

Manual production deploys run from `apps/www` only after approval, using the prebuilt site:

```bash
netlify deploy --prod --no-build --dir "$PWD/dist" --functions "$PWD/netlify/functions" --skip-functions-cache --site fb244c21-771d-4134-8d11-b632f950fac2
```

`apps/www/netlify.toml` sets `GATEPASS_WAITLIST_BANNER=sample` for that build. The page says the address is not kept. The signup host `signup.usegatepass.com` is separate. Leave `WAITLIST_STORE=blob` on the signup site, as below. Do not set that banner on the signup host if addresses should be kept.

Local Approve, for the passkey on this computer, stays at `http://localhost:4177`:

```bash
npm run approve
```

Use localhost. An IP address cannot be the relying party.

## What Approve shows

Approve shows three example requests. A passkey on `https://usegatepass.com` signs the exact amount, payee, and expiry. The checker runs in the browser. Nothing is sent to a bank. There is no customer record in the page.

The passkey relying party id is `usegatepass.com`. The origin must be `https://usegatepass.com` or `https://www.usegatepass.com`. A Netlify preview host is not that origin, so the page loads there and the passkey step refuses.

## Headers

`apps/www/public/_headers` is copied into the publish directory. `apps/www/netlify.toml` sets the same policy. Both say:

- Content-Security-Policy with `script-src 'self'` and `frame-ancestors 'none'`. There is no `unsafe-inline`. Stylesheets are files. A `<style>` block in the page is refused.
- Strict-Transport-Security for one year, including subdomains.
- X-Content-Type-Options: nosniff
- Referrer-Policy: no-referrer
- Permissions-Policy, including `publickey-credentials=(self)`
- X-Frame-Options: DENY
- Hashed files under `/assets/` and `/approve/assets/` are cached for one year. HTML and `sw.js` are `no-cache`.

## Service worker

`/approve/sw.js` is version `gatepass-approver-3`. Its scope is the `/approve/` directory, so it does not control the rest of the site.

Install caches the shell only after every file is fetched. The first install takes control when that cache succeeds. A later version stays waiting until open tabs close, so a bad update does not replace an approval already on screen. Navigation requests try the network first, then the cache. Hashed assets are cache-first.

## Rollback

1. Revert the commit on `main`, or redeploy the previous successful Netlify publish.
2. Confirm `https://usegatepass.com/` and `https://usegatepass.com/approve/` load over HTTPS.
3. Confirm the response headers still include the policy above.
4. Open Approve, reload once, and approve the $250.00 example. The checker should say Valid.

The previous service worker keeps serving until its pages close. Because navigations are network-first, an online reload picks up the restored HTML without waiting for every phone to drop the old worker. If the new worker never finished install, the previous worker stays active.

## 404 and 500

`404.html` is the not-found page. The last redirect sends unknown paths there with status 404. `500.html` is the server-error page. Neither page embeds a script.

## Production gaps

These are not in this deploy. Do not imitate them in the browser.

- A registry of approver public keys, and a way to revoke one without editing the page.
- A store for Decision Records that is not the phone's session.
- An API that creates a real pending request. The three requests in the page are examples.
- Sign-in for the approver. The page does not know who is holding the phone.

Until those exist, Approve is the exact-action ceremony and the on-device checker for the example requests.

## Verify and signup

Create each site from `https://github.com/Swap-neil-spec/gatepass` if it is not already linked. Set the base directory so the build can see the kit at the repo root.

| Site | Base directory | Build command | Publish directory |
| --- | --- | --- | --- |
| Signup | `apps/signup` | `cd ../.. && npm install && npm run build -w @gatepass/signup` | `dist` |
| Verify | `apps/verify` | `cd ../.. && npm install && npm run build -w @gatepass/verify` | `dist` |

The same commands are in `apps/signup/netlify.toml` and `apps/verify/netlify.toml`. Those two builds pin Node 20.

Verify is a static page. The check runs in the browser. Copy link is on every host, including localhost. It copies that host plus a `#gp=` fragment of the record on screen. The fragment is not sent to the server. Open Graph tags are in `apps/verify/index.html`. They do not name a customer or a certification. There is no `og:image` and no `og:url`.

The production check is `https://verify.usegatepass.com`. The production list is `https://signup.usegatepass.com`. On a Valid Decision Record, the control **Issue your own Decision Record** goes to `https://signup.usegatepass.com`. Set `GATEPASS_SIGNUP_URL` on the verify build only to override that. The default is the production signup host.

One shareable link loads the example Decision Record as **Valid**, with no tab click. Tampered stays one tab away. The record is labeled Sample on the check page. Use this URL for apply packs and for the apex "See a real record" control:

```
https://verify.usegatepass.com/#gp=eyJ2IjoxLCJraW5kIjoiZ2F0ZXBhc3MuZGVjaXNpb24iLCJpZCI6ImRyX3NhbXBsZV9hY2F0IiwibmFtZXNwYWNlSWQiOiJuc19zYW1wbGVfZGVzayIsInByb2ZpbGVJZCI6ImdwX25zX3NhbXBsZV9kZXNrIiwicGxheWJvb2tJZCI6InBiX3NhbXBsZV9kZXNrX29wcyIsInBsYXlib29rVmVyc2lvbiI6IjIwMjYtMTAtMjkiLCJwb2xpY3lJZCI6InRpZXItc2FtcGxlLXYxIiwicG9saWN5VmVyc2lvbiI6IjIwMjYtMTAtMjgiLCJmaXJtSWQiOiJmaXJtX3NhbXBsZV9kZXNrIiwiYWdlbnRJZCI6ImRyYWZ0ZXItMDIiLCJwZXJtaXRJZCI6InBtX2FjYXRfc3RhdHVzIiwidG9vbCI6InNlbmRfc3RhdHVzIiwiY2FzZVJlZiI6IkFDQVQtMTE4MiIsImFyZ3NIYXNoIjoic2hhMjU2OjhiMjUxYmEwOWI4MGU1NGM0YWFiYjhkMzYwYWUyYjBjYWJlYjI5Mzg1OTFjZjExZTU2ZjAzZGJjNzFmMmQ1YjEiLCJhY3Rpb25IYXNoIjoic2hhMjU2OjY5Mzg3NjA1NjU5NWJhODZmNzU5OTk0OTNkMmIzMmM2NzJhYzg2YTljMWNiYTM1YjY4YTljMmJmZDhjNjlmYzAiLCJhcHByb3ZlcklkIjoib3BzX2pfcml2ZXJhIiwiYXBwcm92ZXJMYWJlbCI6IkouIFJpdmVyYSwgT3BzIiwicHJlc2VuY2UiOiJzb2Z0d2FyZSIsInJldm9rZVN0YXR1cyI6ImFjdGl2ZSIsInJlc3VsdCI6IndvdWxkX2hhdmVfc2VudCIsInJlY2VpcHRJZCI6ImdwX3JjXzdRMlgiLCJyZWNlaXB0SGFzaCI6InNoYTI1NjpiZTViNzViZmU5NmU4MWZlYmUxY2UzNTY0NGIzMDNiMWYyYzFlYzkzYTVlNTdkMGUwYTE5YjBjOWQ3ZGNhOGVlIiwicHJldkhhc2giOm51bGwsImF0IjoiMjAyNi0xMC0yOFQxODowMjoxNC4wMDBaIiwic3ludGhldGljIjp0cnVlLCJtb2RlbFZlcnNpb24iOm51bGwsInByb21wdEhhc2giOm51bGwsIm91dHB1dEhhc2giOm51bGwsImFsZyI6ImVkMjU1MTkiLCJwdWJsaWNLZXkiOiI1ZDM1OGMwMTI0MWUwMWNiZTM5NzllNjBmZGM4ZGFjNGFkNWYyOTlmODc5ODNhNTUyYWM3MDk0N2IxMjcwNDc5IiwicGF5bG9hZEhhc2giOiJzaGEyNTY6OTk0ZjE5YTUyMzUyZDQyZmE2ZTMwZjFmZTE3YTdiOGViOTNhZDEyZjAwNTFhYTkxODc0OGZjNDNiNDNkYzZlZCIsInNpZ25hdHVyZSI6IjU2OGY1OTFiY2IyZDZhNDMxNzA1MDA3YmYxMGM4YWMzNWE1YTQ4N2IxZDMwMjExYTk0YjZmZjlmZDNiMWYxYmU2YzI3NjQxNDBkY2Q2YjQ3NDk3ZTEzOWVkN2FkNDg3Mjk3ZDk0ZTQ3MjJmMGJiZDVkZjg2Zjg4MTVjMGZhYjA0In0
```

The unlock steps, the publish directory, and the `#gp=` rewrite are in [HTTPS_DEMO.md](HTTPS_DEMO.md). That note does not connect Netlify and does not buy a name. `apps/verify/public/_redirects` is copied into `apps/verify/dist` by the Vite build.

Hero and closing "See a real record" use the pinned Valid record in `apps/verify/src/golden-url.ts`. That string is the same link this file prints above.

## Signup environment

Set these in the Netlify UI for the signup site (Site configuration, Environment variables). Functions read them at runtime. `[build.environment]` in `apps/signup/netlify.toml` is available to the Vite build, not to the function. Names match [.env.example](../.env.example). Do not commit secrets.

| Name | Value | When |
| --- | --- | --- |
| `WAITLIST_STORE` | `blob` | Production. Required in the UI so the function keeps addresses. |
| `GATEPASS_VERIFY_URL` | `https://verify.usegatepass.com` | Production. Vite also inlines the toml value at build time. The page uses this host when the signup host is not localhost. |
| `GATEPASS_TIER_URL` | leave unset | The page tells people to run `npm run tier` |
| `GATEPASS_WAITLIST_BANNER` | leave unset | `sample` means the page says the address is not kept. Do not set that on a host that keeps addresses. |
| `DATABASE_URL` | a pooled connection string | Only if `WAITLIST_STORE=neon`. Not in git. |

`NETLIFY=true` is not set inside Netlify Functions. Do not rely on it being present. `apps/signup/netlify/functions/waitlist.ts` calls `connectLambda(event)` from `@netlify/blobs` before it reads the store, and it sets `NETLIFY=true` when `SITE_ID` or `AWS_LAMBDA_FUNCTION_NAME` is present. Without that, `WAITLIST_STORE=blob` returns 503, "Blob storage only runs on Netlify", even on the real function. The platform sets `SITE_ID` or `AWS_LAMBDA_FUNCTION_NAME`. It does not set `NETLIFY`.

The function that answers `POST /api/waitlist` is `apps/signup/netlify/functions/waitlist.ts`. `apps/signup/netlify.toml` redirects that path to the function. A site created without that file, or with the redirect removed, will not save the form.

How the function keeps an address:

| `WAITLIST_STORE` | Also set | What happens |
| --- | --- | --- |
| `file` | `WAITLIST_FILE` to a writable path | Appends one JSON line per new address. A repeat is not stored twice. |
| `neon` | `DATABASE_URL` | Writes the `gatepass_waitlist` table. |
| `blob` | `SITE_ID` or `AWS_LAMBDA_FUNCTION_NAME` (the platform sets one of these) | Writes the site blob store `gatepass-waitlist`. The function sets `NETLIFY=true` from those signals and calls `connectLambda(event)`. Off that runtime this returns 503 and does not claim the address was kept. |
| `demo` | nothing | Process memory for that invocation. The response retention is `sample`. Not the production list. |
| unset | a Netlify runtime signal, as above | Same as `blob`. Production does not fall back to process memory. |
| unset | nothing | On a laptop, `npm run signup` appends `apps/signup/data/waitlist.jsonl`, which git ignores. |

## On this computer

```bash
npm install
npm test
npm run signup
npm run verify
npm run www
```

Signup is http://127.0.0.1:4175. Verify is http://127.0.0.1:4173. The apex page is http://127.0.0.1:4176.
