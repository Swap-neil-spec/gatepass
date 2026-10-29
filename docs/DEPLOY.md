# Deploy on the free tier

Two Vercel projects, both static builds from this repo. The waitlist on a laptop stays a file. On Vercel, addresses are kept only after Neon is connected. Until then the page says demo mode and does not pretend to remember them.

No credit card is required for the Vercel hobby plan or the Neon free plan. This machine does not have a Vercel login, so these steps are the path, not a finished deploy.

## Projects

Create two projects from `https://github.com/Swap-neil-spec/gatepass`. In each project, set the root directory as below. Leave the install command as `npm install` so the workspace at the repo root still installs.

| Project | Root directory | What it serves |
| --- | --- | --- |
| gatepass-signup | `apps/signup` | Early access page and `POST /api/waitlist` |
| gatepass-verify | `apps/verify` | Receipt check |

Tier can be a third project with root `apps/tier-demo` and the same Vite settings. Until that exists, the desk stays `npm run tier` on a laptop.

Framework preset: Vite. Build command: `npm run build`. Output directory: `dist`. The `vercel.json` in each app already says that.

## Environment

Set these on the signup project. Leave them blank locally. Names match [.env.example](../.env.example).

| Name | Signup project | When |
| --- | --- | --- |
| `GATEPASS_VERIFY_URL` | `https://<verify-project>.vercel.app` | After the verify project has a URL |
| `GATEPASS_TIER_URL` | only if you hosted Tier | Otherwise the page tells people to run `npm run tier` |
| `GATEPASS_WAITLIST_BANNER` | `demo` | Until Neon is connected |
| `WAITLIST_STORE` | unset, or `neon` | `neon` only together with `DATABASE_URL` |
| `DATABASE_URL` | Neon pooled connection string | Free Neon project. Do not commit it |

The verify project needs no env vars. Once it is on a public host, the page shows Copy demo link. That button stays off on localhost.

Redeploy signup after the verify URL exists so the buttons point at it.

## One command, after you are logged in

From the repo, with the Vercel CLI already authenticated:

```bash
npx vercel deploy apps/verify --prod --yes
npx vercel deploy apps/signup --prod --yes
```

The first login is `npx vercel login`. There is no token in this environment, so that step has to be you.

If the dashboard is easier, import the GitHub repo twice and set the root directory for each project. Production deploys on every push to the production branch you choose. This pull request is not that branch yet.

## Neon, when you want the list kept

1. Create a Neon project on the free tier. No card if the free tier still allows that. Copy the pooled connection string.
2. In the signup project, set `DATABASE_URL` to that string and `WAITLIST_STORE` to `neon`.
3. Remove `GATEPASS_WAITLIST_BANNER`, or set it to anything other than `demo`.
4. Redeploy signup.

The table is `gatepass_waitlist` (`email`, `role`, `created_at`). The function creates it on first save. A duplicate email is accepted again and not stored twice.

If `WAITLIST_STORE=neon` and `DATABASE_URL` is missing, the API returns an error and does not claim the address was kept.

## What stays local

`npm run signup` does not read `DATABASE_URL`. It appends `apps/signup/data/waitlist.jsonl`, which git ignores.

`npm run tier` is the desk demo until you create the optional third project.
