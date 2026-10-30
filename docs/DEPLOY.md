# Deploy usegatepass.com

Apex `https://usegatepass.com` is the landing host. Verify already answers at `https://verify.usegatepass.com`. This file does not call Netlify and does not hold a token. CoS deploys with `NETLIFY_AUTH_TOKEN`.

One production landing on the apex site. Verify stays the existing site. Signup stays the existing site and links at the verify host.

## Site ids

| Role | Site id | Base directory | Public host |
| --- | --- | --- | --- |
| Apex landing | `fb244c21` | `apps/www` | `https://usegatepass.com` |
| Verify | `47c64d0e-eed5-4548-9ace-2c0f86e66b61` | `apps/verify` | `https://verify.usegatepass.com` |
| Signup | `92d62687-f55c-41ed-a86f-370dd6493ed0` | `apps/signup` | `https://signup.usegatepass.com` |

`fb244c21` is the id as given. The verify and signup ids are the full ids.

## Apex, site fb244c21

Settings match [apps/www/netlify.toml](../apps/www/netlify.toml).

| Setting | Value |
| --- | --- |
| Base directory | `apps/www` |
| Build command | `cd ../.. && npm install && npm run build -w @gatepass/www` |
| Publish directory | `dist` |
| Node | 20 |
| Functions | `apps/signup/netlify/functions` (path in the toml) |

Environment on that site:

| Name | Value |
| --- | --- |
| `GATEPASS_WAITLIST_BANNER` | `demo` |
| `WAITLIST_STORE` | leave unset until a database exists |
| `DATABASE_URL` | do not set in git |

Routes after this build: `/` landing, `/mars/`, `/signup/`, `/trust/`, `/verify/` (same check, also linked out to the verify host). `POST /api/waitlist` hits the signup function. Demo mode until `WAITLIST_STORE` is `neon` or `blob`.

Custom domain `usegatepass.com` is already on this site. Publish this build to replace the placeholder. Do not attach a Mars hostname yet.

## Signup, site 92d62687-f55c-41ed-a86f-370dd6493ed0

Settings match [apps/signup/netlify.toml](../apps/signup/netlify.toml).

| Name | Value |
| --- | --- |
| `GATEPASS_VERIFY_URL` | `https://verify.usegatepass.com` |
| `GATEPASS_WAITLIST_BANNER` | `demo` |
| `GATEPASS_TIER_URL` | leave unset |

The toml sets the first two for the next build. Trigger a deploy of this site after the merge so the form points at verify.

## Verify, site 47c64d0e-eed5-4548-9ace-2c0f86e66b61

No change required for the landing. Base directory `apps/verify`. The page is static. It needs no environment variables. `#gp=` links use whatever origin is serving the page.

## Demo clip swap

The home page plays `apps/www/public/demo/gatepass-mars-demo.mp4` (the existing 17-second local recording). To replace it without a layout change, add `apps/www/public/demo/demo.mp4` and redeploy. The page prefers `demo.mp4` when that file is present.

Mars photographs, if added later, go in `apps/www/public/mars/` as `brief-ciso.png`, `console-to-brief.png`, `demo-blocked.png`, and `demo-valid-hold.png`. Until those files are in the build, the page shows the same synthetic copy as text.

## Smoke after the apex publish

1. `https://usegatepass.com` shows the receipt hero. Tamper it, then read Tampered.
2. The video control plays. The caption names `passkey_stub` and synthetic Demo BD.
3. `/mars/` shows the heal gate: no record, Tampered, and Revoked do not heal; Valid says no wire was sent.
4. `/signup/` accepts an email and says the address is not kept after restart.
5. A verify link opens `https://verify.usegatepass.com`.
