# Deploy later, on Netlify

Nothing is deployed. There is no public URL. Do not paste a localhost address into an application as if it were hosted.

The host, when Neil connects an account, is Netlify. Two sites. This file does not create them.

`apps/signup/vercel.json` and `apps/verify/vercel.json` are leftover project files. They are not the path.

## Sites

Create two sites from `https://github.com/Swap-neil-spec/gatepass`. Set the base directory so the build can see the kit at the repo root.

| Site | Base directory | Build command | Publish directory |
| --- | --- | --- | --- |
| Signup | `apps/signup` | `cd ../.. && npm install && npm run build -w @gatepass/signup` | `dist` |
| Verify | `apps/verify` | `cd ../.. && npm install && npm run build -w @gatepass/verify` | `dist` |

The same commands are in `apps/signup/netlify.toml` and `apps/verify/netlify.toml`. Node 20.

Verify is a static page. The check runs in the browser. It needs no environment variables. Copy link is on every host, including localhost. It copies that host plus a `#gp=` fragment of the record on screen. The fragment becomes a public link only when this site has a public origin. Open Graph tags are in `apps/verify/index.html`. They do not name a domain, a customer, or a certification. There is no `og:image` and no `og:url`, because no host exists to point at.

The unlock steps, the publish directory, and the `#gp=` rewrite are in [HTTPS_DEMO.md](HTTPS_DEMO.md). That note does not connect Netlify and does not buy a name. `apps/verify/public/_redirects` is copied into `apps/verify/dist` by the Vite build.

## Signup environment

Set these on the signup site after the verify site has a URL. Names match [.env.example](../.env.example). Do not commit the values.

| Name | Value | When |
| --- | --- | --- |
| `GATEPASS_VERIFY_URL` | the verify site's HTTPS URL | After that site exists |
| `GATEPASS_TIER_URL` | leave unset | The page tells people to run `npm run tier` |
| `GATEPASS_WAITLIST_BANNER` | `demo` | Until a database is connected |
| `WAITLIST_STORE` | unset, or `neon` | `neon` only together with `DATABASE_URL` |
| `DATABASE_URL` | a pooled connection string | Not in git |

The function that answers `POST /api/waitlist` is `apps/signup/netlify/functions/waitlist.ts`. `apps/signup/netlify.toml` redirects that path to the function. A site created without that file, or with the redirect removed, will not save the form. Attach the function by using this toml when the account is connected. This pass does not create the site and does not call Netlify.

How the function keeps an address:

| `WAITLIST_STORE` | Also set | What happens |
| --- | --- | --- |
| `file` | `WAITLIST_FILE` to a writable path | Appends one JSON line per new address. A repeat is not stored twice. |
| `neon` | `DATABASE_URL` | Writes the `gatepass_waitlist` table. |
| `blob` | nothing else, on Netlify | Writes the site blob store `gatepass-waitlist`. Off Netlify this returns an error and does not claim the address was kept. |
| unset | nothing | On Netlify the address stays in memory for that process and the response says demo. On a laptop, `npm run signup` still appends `apps/signup/data/waitlist.jsonl`, which git ignores. |

Tier stays `npm run tier` on a laptop.

## What to run until then

```bash
npm install
npm test
npm run signup
npm run verify
```

Signup is http://127.0.0.1:4175. Verify is http://127.0.0.1:4173.
