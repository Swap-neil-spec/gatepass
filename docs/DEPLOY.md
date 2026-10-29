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

Verify is a static page. The check runs in the browser. It needs no environment variables. On a public host the page shows Copy demo link. That button stays off on localhost.

## Signup environment

Set these on the signup site after the verify site has a URL. Names match [.env.example](../.env.example). Do not commit the values.

| Name | Value | When |
| --- | --- | --- |
| `GATEPASS_VERIFY_URL` | the verify site's HTTPS URL | After that site exists |
| `GATEPASS_TIER_URL` | leave unset | The page tells people to run `npm run tier` |
| `GATEPASS_WAITLIST_BANNER` | `demo` | Until a database is connected |
| `WAITLIST_STORE` | unset, or `neon` | `neon` only together with `DATABASE_URL` |
| `DATABASE_URL` | a pooled connection string | Not in git |

On Netlify, with no database, the waitlist handler keeps the address in memory for that process only and reports demo retention. It does not claim the address was stored. The laptop command `npm run signup` still appends `apps/signup/data/waitlist.jsonl`, which git ignores.

The local Vite server answers `POST /api/waitlist`. A Netlify site will not, until a function is attached. Do not treat the hosted form as working until that function has been tried. Tier stays `npm run tier` on a laptop.

## What to run until then

```bash
npm install
npm test
npm run signup
npm run verify
```

Signup is http://127.0.0.1:4175. Verify is http://127.0.0.1:4173.
