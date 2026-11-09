# Free stack

Day one costs nothing to run. `npm install`, `npm test`, and the two local pages do not call a model, a database, or a paid API. Leave `.env` empty. The only env file in git is [.env.example](.env.example), and every value in it is blank.

Do not commit a real key. `.gitignore` already drops `.env`.

## What runs today, with no account

| Piece | Where | Needs a key? |
| --- | --- | --- |
| Kit and tests | `npm test` | No |
| Early access page | `npm run signup` on port 4175 | No |
| Receipt check | `npm run verify`, then any static host | No |
| Tier queue and eval | `npm run tier`, `npm run eval` | No |

The waitlist writes to `apps/signup/data/waitlist.jsonl`. That file is gitignored. `npm run signup` does not need a database.

On the Netlify signup site, set `WAITLIST_STORE=blob` in the site environment. The function writes the blob store `gatepass-waitlist`. `NETLIFY=true` is not set inside Functions. `waitlist.ts` sets it when `SITE_ID` or `AWS_LAMBDA_FUNCTION_NAME` is present, and calls `connectLambda(event)` before it reads the store. Production does not keep the list in process memory. `GATEPASS_WAITLIST_BANNER=sample` is only for a host that is honest about forgetting addresses. The page says the address is not kept. The value is not shown as banner text. Neon remains optional: `WAITLIST_STORE=neon` and `DATABASE_URL`. The steps are in [docs/DEPLOY.md](docs/DEPLOY.md). The local server does not read `DATABASE_URL`.

The verify app builds to `apps/verify/dist`. The Tier app builds to `apps/tier-demo/dist`. Both are static files.

## Planned, still free tier, not wired

I am not calling these from the demo. A live model would make the advice eval non-deterministic, and the gate is supposed to be policy data, not a prompt.

| Need | Free tier | Env name |
| --- | --- | --- |
| A later drafter, if I add one | Groq free tier | `GROQ_API_KEY` |
| Receipt registry | Neon free tier | `NEON_DATABASE_URL` |
| Receipt registry, alternate | Supabase free tier | `SUPABASE_URL`, `SUPABASE_ANON_KEY` |
| Host the apex, signup, and verify | Cloudflare Pages free plan. Netlify remains the rollback. | KV binding `WAITLIST` on signup. See [docs/DEPLOY_CLOUDFLARE.md](docs/DEPLOY_CLOUDFLARE.md) |

Copy `.env.example` to `.env` only when one of those is actually connected. Until then the demo is finer with the file absent.

## Host notes

Netlify can serve `apps/verify/dist` and `apps/signup/dist` as static sites when an account is connected. No server adapter is required for the check itself, because verification runs in the browser against the pinned demo key. A production registry, with firm keys and revocation the counterparty can fetch, is a later service. It is not this deploy.

## What I will not bolt on to save a dollar

No second agent framework, no hosted simulation runtime, and no paid compliance API dressed up as the product. The kit is the distribution. The receipt page is the loop. The Tier demo is the proof that the gate can say no.
