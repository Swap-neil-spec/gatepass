# Deploy on Cloudflare Pages

Three projects already exist. Do not create them again.

| Project | App | Hostname | Production branch |
| --- | --- | --- | --- |
| `gatepass-www` | `apps/www` | `usegatepass.com` and `www.usegatepass.com` | `main` |
| `gatepass-verify` | `apps/verify` | `verify.usegatepass.com` | `main` |
| `gatepass-signup` | `apps/signup` | `signup.usegatepass.com` | `main` |

Node 20. Run the builds from the repo root. `wrangler pages deploy` reads `wrangler.toml` in the current directory, including `name` and `pages_build_output_dir`, and it compiles `functions/` from that same directory. Run it from the app directory, not the repo root.

Netlify config stays in each `netlify.toml`. A rollback is the same Netlify build as today. This file does not delete a Netlify site and does not change DNS by itself.

There is no `/demo` redirect and no security-header block in the Netlify config. The Pages `_redirects` files match the redirects that exist, plus `/mars` to `/` and `www` to the apex.

## Build command and output directory

From the repo root:

```bash
npm install
npm run build -w @gatepass/www
npm run build -w @gatepass/verify
npm run build -w @gatepass/signup
```

| App | Build command | Output directory |
| --- | --- | --- |
| Apex | `npm run build -w @gatepass/www` | `apps/www/dist` |
| Verify | `npm run build -w @gatepass/verify` | `apps/verify/dist` |
| Signup | `npm run build -w @gatepass/signup` | `apps/signup/dist` |

If a Pages project root is set to the app directory, the build command is the same string as Netlify, and the output directory is `dist`:

```bash
cd ../.. && npm install && npm run build -w @gatepass/www
cd ../.. && npm install && npm run build -w @gatepass/verify
cd ../.. && npm install && npm run build -w @gatepass/signup
```

## Environment variables

Vite inlines `GATEPASS_*` at build time. Defaults are the production hosts, so a build with these unset still points at the real subdomains. Set the `pages.dev` hosts before DNS moves, build, deploy, then build again with the production hosts (or with the variables unset) after DNS is verified.

| App | Build-time variable | Production value | Before DNS |
| --- | --- | --- | --- |
| Apex | `GATEPASS_VERIFY_URL` | `https://verify.usegatepass.com` | `https://gatepass-verify.pages.dev` |
| Apex | `GATEPASS_SIGNUP_URL` | `https://signup.usegatepass.com` | `https://gatepass-signup.pages.dev` |
| Apex | `GATEPASS_WAITLIST_BANNER` | `sample` | `sample` |
| Verify | `GATEPASS_SIGNUP_URL` | `https://signup.usegatepass.com` | `https://gatepass-signup.pages.dev` |
| Signup | `GATEPASS_VERIFY_URL` | `https://verify.usegatepass.com` | `https://gatepass-verify.pages.dev` |

Leave `GATEPASS_WAITLIST_BANNER` unset on the signup build. `sample` makes the page say the address is not kept.

Signup runtime: KV binding `WAITLIST` (below). Do not set `WAITLIST_STORE` on that project. The function uses the binding and answers `{"ok":true,"retention":"kept",...}`.

Apex runtime: `apps/www/wrangler.toml` sets `WAITLIST_STORE=demo`. That project has no KV binding. The form answers `retention` `sample` and does not write. Do not attach `WAITLIST` to `gatepass-www`.

Verify has no runtime variables.

Example before DNS, from the repo root:

```bash
export GATEPASS_VERIFY_URL=https://gatepass-verify.pages.dev
export GATEPASS_SIGNUP_URL=https://gatepass-signup.pages.dev
export GATEPASS_WAITLIST_BANNER=sample
npm run build -w @gatepass/www
unset GATEPASS_WAITLIST_BANNER
npm run build -w @gatepass/verify
npm run build -w @gatepass/signup
```

After the hostnames answer on Pages, unset `GATEPASS_VERIFY_URL` and `GATEPASS_SIGNUP_URL`, keep `GATEPASS_WAITLIST_BANNER=sample` for the apex only, and build again.

## KV namespace

The namespace already exists. Do not create another one.

| | |
| --- | --- |
| Title | `gatepass-waitlist` |
| Binding | `WAITLIST` |
| Id | `c3f41fe5c7fb4ba8b749319f89db7fa9` |

The id is in `apps/signup/wrangler.toml`:

```toml
[[kv_namespaces]]
binding = "WAITLIST"
id = "c3f41fe5c7fb4ba8b749319f89db7fa9"
```

`npx wrangler pages deploy` from `apps/signup` uploads that binding with the Functions bundle.

Reference only, if the namespace is missing:

```bash
npx wrangler kv namespace create gatepass-waitlist --binding WAITLIST
```

Paste the printed id into the `WAITLIST` binding. The binding name must stay `WAITLIST`.

Reference only, if a project is missing:

```bash
npx wrangler pages project create gatepass-www --production-branch main
npx wrangler pages project create gatepass-verify --production-branch main
npx wrangler pages project create gatepass-signup --production-branch main
```

## Deploy

Log in once: `npx wrangler login`.

```bash
cd apps/www && npx wrangler pages deploy
cd apps/verify && npx wrangler pages deploy
cd apps/signup && npx wrangler pages deploy
```

Each command uses the `name` and `pages_build_output_dir` in that app's `wrangler.toml`. The output directory is `dist`. Equivalent explicit form:

```bash
cd apps/www && npx wrangler pages deploy dist --project-name gatepass-www
cd apps/verify && npx wrangler pages deploy dist --project-name gatepass-verify
cd apps/signup && npx wrangler pages deploy dist --project-name gatepass-signup
```

Add `--commit-dirty` only when the git checkout is dirty and wrangler refuses to deploy.

Check the `pages.dev` hosts before any DNS change:

- `https://gatepass-www.pages.dev`
- `https://gatepass-verify.pages.dev`
- `https://gatepass-signup.pages.dev/api/waitlist` with `POST` and a test address you control. The JSON includes `"ok":true` and `"retention":"kept"`.

## Import the waitlist

Export the Netlify Blobs store `gatepass-waitlist` as one JSON array of `{store, key, value}`:

```json
[
  {
    "store": "gatepass-waitlist",
    "key": "gatepass:ada@firm.example",
    "value": "{\"email\":\"ada@firm.example\",\"product\":\"gatepass\",\"role\":\"ops\",\"at\":\"2026-10-30T18:00:00.000Z\"}"
  }
]
```

`store` is the Blobs store name. `key` is the blob key (`{product}:{lowercase email}`). `value` is the stored JSON. A string is written unchanged. An object is stored with `JSON.stringify`. Rows whose `store` is not `gatepass-waitlist` are not written. A key that already exists is left unchanged, so running the script again does not duplicate or replace a row.

From the repo root, after `npx wrangler login`:

```bash
node scripts/import-waitlist-to-kv.mjs export.json --dry-run
node scripts/import-waitlist-to-kv.mjs export.json
```

The namespace id is read from `apps/signup/wrangler.toml`. Override it with `--namespace-id` or `WAITLIST_NAMESPACE_ID`. The script calls `npx wrangler@4.159.0 kv key list` and `kv bulk put` with `--remote`. It prints counts only (`wrote`, `skipped`, `other_store`, `invalid`). It does not print keys or values.

## Custom domains, then DNS

Attach the hostname in the Pages project first, while Porkbun still points at Netlify. The hostname stays pending until DNS moves, and Netlify keeps serving the live site.

1. `gatepass-www`: add `usegatepass.com` and `www.usegatepass.com`.
2. `gatepass-verify`: add `verify.usegatepass.com`.
3. `gatepass-signup`: add `signup.usegatepass.com`.

Then at Porkbun, replace the records. Porkbun ALIAS is the apex record. Leave the proxy off (DNS only). Cloudflare Pages serves HTTPS.

| Type | Host | Value |
| --- | --- | --- |
| ALIAS | `usegatepass.com` | `gatepass-www.pages.dev` |
| CNAME | `www` | `gatepass-www.pages.dev` |
| CNAME | `verify` | `gatepass-verify.pages.dev` |
| CNAME | `signup` | `gatepass-signup.pages.dev` |

`www.usegatepass.com` 301s to `https://usegatepass.com`. `/mars` and `/mars/` 301 to `/`.

If the Pages UI shows an extra TXT or CNAME for certificate validation, add that record too.

## Cutover order

1. Build and `wrangler pages deploy` all three apps. Confirm the `pages.dev` hosts, including a waitlist `POST` you control.
2. Import the blob export. Run it again and confirm `wrote 0` with the existing keys skipped.
3. Attach the custom domains in Pages. Do not change Porkbun yet. Netlify stays live.
4. Switch the four Porkbun records in the table above.
5. Confirm `https://usegatepass.com`, `https://www.usegatepass.com` (lands on the apex), `https://verify.usegatepass.com`, and `https://signup.usegatepass.com`. `POST https://signup.usegatepass.com/api/waitlist` still returns `"retention":"kept"`.
6. Leave the Netlify sites in place until those checks pass. This file does not delete them.
