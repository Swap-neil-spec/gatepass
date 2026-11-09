# Deploy later, on Netlify

Cloudflare Pages is the host to cut over to. The commands, env vars, KV binding, and DNS records are in [DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md). This file stays the Netlify rollback. It does not create a site and does not change DNS.

Do not paste a localhost address into an application as if it were hosted. The production hosts are `https://signup.usegatepass.com` and `https://verify.usegatepass.com`. This file does not create the sites and does not change DNS.

The host, when Neil connects an account, is Netlify. Two sites. This file does not create them.

`apps/signup/vercel.json` and `apps/verify/vercel.json` are leftover project files. They are not the path.

## Sites

Create two sites from `https://github.com/Swap-neil-spec/gatepass`. Set the base directory so the build can see the kit at the repo root.

| Site | Base directory | Build command | Publish directory |
| --- | --- | --- | --- |
| Signup | `apps/signup` | `cd ../.. && npm install && npm run build -w @gatepass/signup` | `dist` |
| Verify | `apps/verify` | `cd ../.. && npm install && npm run build -w @gatepass/verify` | `dist` |

The same commands are in `apps/signup/netlify.toml` and `apps/verify/netlify.toml`. Node 20.

Verify is a static page. The check runs in the browser. Copy link is on every host, including localhost. It copies that host plus a `#gp=` fragment of the record on screen. The fragment is not sent to the server. Open Graph tags are in `apps/verify/index.html`. They do not name a customer or a certification. There is no `og:image` and no `og:url`.

The production check is `https://verify.usegatepass.com`. The production list is `https://signup.usegatepass.com`. This file does not create either site. On a Valid Decision Record, **Issue your own Decision Record in 60s →** goes to `https://signup.usegatepass.com`. Set `GATEPASS_SIGNUP_URL` on the verify build only to override that. The default is the production signup host.

One shareable link loads the synthetic sample Decision Record as **Valid**, with no tab click. Tampered stays one tab away. The record is labeled Synthetic. Use this URL for apply packs and for the apex "See a real record" control:

```
https://verify.usegatepass.com/#gp=eyJ2IjoxLCJraW5kIjoiZ2F0ZXBhc3MuZGVjaXNpb24iLCJpZCI6ImRyX3NhbXBsZV9hY2F0IiwibmFtZXNwYWNlSWQiOiJuc19kZW1vX2JkIiwicHJvZmlsZUlkIjoiZ3BfbnNfZGVtb19iZCIsInBsYXlib29rSWQiOiJwYl9kZW1vX2JkX29wcyIsInBsYXlib29rVmVyc2lvbiI6IjIwMjYtMTAtMjkiLCJwb2xpY3lJZCI6InRpZXItc3ludGhldGljLXYxIiwicG9saWN5VmVyc2lvbiI6IjIwMjYtMTAtMjgiLCJmaXJtSWQiOiJmaXJtX2RlbW9fYmQiLCJhZ2VudElkIjoiZHJhZnRlci0wMiIsInBlcm1pdElkIjoicG1fYWNhdF9zdGF0dXMiLCJ0b29sIjoic2VuZF9zdGF0dXMiLCJjYXNlUmVmIjoiQUNBVC0xMTgyIiwiYXJnc0hhc2giOiJzaGEyNTY6OGIyNTFiYTA5YjgwZTU0YzRhYWJiOGQzNjBhZTJiMGNhYmViMjkzODU5MWNmMTFlNTZmMDNkYmM3MWYyZDViMSIsImFjdGlvbkhhc2giOiJzaGEyNTY6ZDc5YzBjNWE4OGE2MDdjMDM0Y2Q4YTBkYzJmZTg3ZmJkNDdjMWU0ODYzMGZiYzczYzBiYWExMzgxMTZhZTc0OCIsImFwcHJvdmVySWQiOiJvcHNfal9yaXZlcmEiLCJhcHByb3ZlckxhYmVsIjoiSi4gUml2ZXJhLCBPcHMiLCJwcmVzZW5jZSI6InNvZnR3YXJlIiwicmV2b2tlU3RhdHVzIjoiYWN0aXZlIiwicmVzdWx0Ijoid291bGRfaGF2ZV9zZW50IiwicmVjZWlwdElkIjoiZ3BfcmNfN1EyWCIsInJlY2VpcHRIYXNoIjoic2hhMjU2OjgzMTNiZGE4NTM0YmQ2YjUxNmZjYTNiN2YxYTZiOWU0ZGNjOWYzNGI2NGQ0YzE3ZjYyODE3M2EzMDZiOGQwNWUiLCJwcmV2SGFzaCI6bnVsbCwiYXQiOiIyMDI2LTEwLTI4VDE4OjAyOjE0LjAwMFoiLCJzeW50aGV0aWMiOnRydWUsIm1vZGVsVmVyc2lvbiI6bnVsbCwicHJvbXB0SGFzaCI6bnVsbCwib3V0cHV0SGFzaCI6bnVsbCwiYWxnIjoiZWQyNTUxOSIsInB1YmxpY0tleSI6IjVkMzU4YzAxMjQxZTAxY2JlMzk3OWU2MGZkYzhkYWM0YWQ1ZjI5OWY4Nzk4M2E1NTJhYzcwOTQ3YjEyNzA0NzkiLCJwYXlsb2FkSGFzaCI6InNoYTI1NjpjNzRjOWNhMzg2YzdkNGViMjY3ZDgwMTM3ODM5MWRkM2JlMDJjMTcyZTcyNDUxOWM0MmM0NzQwMGZkNzEyOTBkIiwic2lnbmF0dXJlIjoiZjdmZjgxZDJmNmUwYWZhYWYwZWViMjUwM2VmYmYyZDFjYzA5YTgzMjEzNTVjMzk5NTg3ZWQ4ODIwYjhlMTg1MDgxNmVkNTNlYWQ5NDVjMWJmNjFlOWQ0ZGU3ZjU3MWM1NTNlZDdkYjk1OTk3MzlkZjY2ZjhkZDdhYjY1NDdkMDAifQ
```

The unlock steps, the publish directory, and the `#gp=` rewrite are in [HTTPS_DEMO.md](HTTPS_DEMO.md). That note does not connect Netlify and does not buy a name. `apps/verify/public/_redirects` is copied into `apps/verify/dist` by the Vite build.

## Signup environment

Set these in the Netlify UI for the signup site (Site configuration → Environment variables). Functions read them at runtime. `[build.environment]` in `apps/signup/netlify.toml` is available to the Vite build, not to the function. Names match [.env.example](../.env.example). Do not commit secrets.

| Name | Value | When |
| --- | --- | --- |
| `WAITLIST_STORE` | `blob` | Production. Required in the UI so the function keeps addresses. |
| `GATEPASS_VERIFY_URL` | `https://verify.usegatepass.com` | Production. Vite also inlines the toml value at build time. The page uses this host when the signup host is not localhost. |
| `GATEPASS_TIER_URL` | leave unset | The page tells people to run `npm run tier` |
| `GATEPASS_WAITLIST_BANNER` | leave unset | `sample` means the page says the address is not kept. Do not set that on a host that keeps addresses. |
| `DATABASE_URL` | a pooled connection string | Only if `WAITLIST_STORE=neon`. Not in git. |

`NETLIFY=true` is not set inside Netlify Functions. Do not rely on it being present. `apps/signup/netlify/functions/waitlist.ts` calls `connectLambda(event)` from `@netlify/blobs` before it reads the store, and it sets `NETLIFY=true` when `SITE_ID` or `AWS_LAMBDA_FUNCTION_NAME` is present. Without that, `WAITLIST_STORE=blob` returns 503, "Blob storage only runs on Netlify", even on the real function. The platform sets `SITE_ID` or `AWS_LAMBDA_FUNCTION_NAME`. It does not set `NETLIFY`.

The function that answers `POST /api/waitlist` is `apps/signup/netlify/functions/waitlist.ts`. `apps/signup/netlify.toml` redirects that path to the function. A site created without that file, or with the redirect removed, will not save the form. Attach the function by using this toml when the account is connected. This file does not create the site and does not call Netlify.

How the function keeps an address:

| `WAITLIST_STORE` | Also set | What happens |
| --- | --- | --- |
| `file` | `WAITLIST_FILE` to a writable path | Appends one JSON line per new address. A repeat is not stored twice. |
| `neon` | `DATABASE_URL` | Writes the `gatepass_waitlist` table. |
| `blob` | `SITE_ID` or `AWS_LAMBDA_FUNCTION_NAME` (the platform sets one of these) | Writes the site blob store `gatepass-waitlist`. The function sets `NETLIFY=true` from those signals and calls `connectLambda(event)`. Off that runtime this returns 503 and does not claim the address was kept. |
| `demo` | nothing | Process memory for that invocation. The response retention is `sample`. Not the production list. |
| unset | a Netlify runtime signal, as above | Same as `blob`. Production does not fall back to process memory. |
| unset | nothing | On a laptop, `npm run signup` appends `apps/signup/data/waitlist.jsonl`, which git ignores. |

Tier stays `npm run tier` on a laptop.

## What to run until then

```bash
npm install
npm test
npm run signup
npm run verify
```

Signup is http://127.0.0.1:4175. Verify is http://127.0.0.1:4173. The apex page is http://127.0.0.1:4176 (`npm run www`).

## Apex

`apps/www` is the page for `usegatepass.com`. Site id prefix `fb244c21`. Base directory `apps/www`, publish `dist`, Node 20. The build command is in `apps/www/netlify.toml`. This file does not create the site and does not call Netlify.

`apps/www/netlify.toml` sets `GATEPASS_WAITLIST_BANNER=sample` for that build. The page says the address is not kept. The signup host `signup.usegatepass.com` is separate. Leave `WAITLIST_STORE=blob` on the signup site, as above. Do not set that banner on the signup host if addresses should be kept.

Hero and closing "See a real record" use the pinned Valid sample in `apps/verify/src/golden-url.ts`. That string is the same link this file prints above.
