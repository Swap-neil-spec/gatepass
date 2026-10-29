# Deploy when Vercel is connected

Nothing is deployed. There is no public URL. Do not paste a localhost address into an application as if it were hosted.

Signup and verify are ready for two Vercel projects. Connect an account, then create the projects. This file does not run that step.

## Projects

Import `https://github.com/Swap-neil-spec/gatepass` twice. Set the root directory as below. Each app's `vercel.json` installs from the repo root and builds that workspace, because the kit lives outside the app folder.

| Project | Root directory | What it serves |
| --- | --- | --- |
| gatepass-signup | `apps/signup` | Early access page and `POST /api/waitlist` |
| gatepass-verify | `apps/verify` | Receipt check |

The waitlist function is `apps/signup/api/waitlist.ts`. Without `DATABASE_URL` it writes `/tmp`, which does not survive a restart. Set `GATEPASS_WAITLIST_BANNER` to `demo` until a database is connected, so the page does not pretend to keep the address.

Tier stays `npm run tier` on a laptop. It is not part of this two-project setup.

Framework preset: Vite. Output directory: `dist`.

## Environment

Set these on the signup project after the verify project has a URL. Names match [.env.example](../.env.example). Do not commit the values.

| Name | Signup project | When |
| --- | --- | --- |
| `GATEPASS_VERIFY_URL` | the verify project's HTTPS URL | After that project exists |
| `GATEPASS_TIER_URL` | leave unset | The page tells people to run `npm run tier` |
| `GATEPASS_WAITLIST_BANNER` | `demo` | Until a database is connected |
| `WAITLIST_STORE` | unset, or `neon` | `neon` only together with `DATABASE_URL` |
| `DATABASE_URL` | a pooled connection string | Not in git |

The verify project needs no env vars. On a public host the page shows Copy demo link. That button stays off on localhost.

## What stays local until then

```bash
npm install
npm test
npm run signup
npm run verify
```

Signup is http://127.0.0.1:4175. Verify is http://127.0.0.1:4173. `npm run signup` appends `apps/signup/data/waitlist.jsonl`, which git ignores.
