# HTTPS demo

The live check is `https://verify.usegatepass.com`. The landing host is `https://usegatepass.com` (apex site `fb244c21`). Steps and the signup verify URL are in [DEPLOY.md](DEPLOY.md). The rest of this note is the earlier publish path for the verify site.

# HTTPS demo, not connected

29 October 2026. Nothing in this file creates a site, buys a name, or changes DNS. There is no public URL. Do not paste a host into an application until that host answers.

The verify page is a static build. The check runs in the browser. Copy link uses whatever origin is serving the page, plus `#gp=` and the record. The hash is not sent to the server. Open Graph tags do not name a domain. There is no `og:url`.

## Publish path

One Netlify site, when Neil connects an account. Base directory `apps/verify`. The settings are in [apps/verify/netlify.toml](../apps/verify/netlify.toml).

| Setting | Value |
| --- | --- |
| Base directory | `apps/verify` |
| Build command | `cd ../.. && npm install && npm run build -w @gatepass/verify` |
| Publish directory | `dist` |
| Resolved publish path | `apps/verify/dist` |
| Node | 20 |

`apps/verify/public/_redirects` is copied into that `dist`. It sends an unknown path to `index.html` with status 200. A real file, including the script and the favicon, is still served as a file. `#gp=` never needs a redirect.

Signup is a second site, documented in [DEPLOY.md](DEPLOY.md). It is not required for the public check. Tier stays `npm run tier` on a laptop. Do not publish the desk as this site.

## When Neil says deploy

1. Connect Netlify to this repo. The site can track `main` after this branch is merged, or this branch until then. Base directory `apps/verify`. Use the toml above. This repo does not connect the account.
2. After the name is bought and DNS is pointed, attach that custom domain on the Netlify site. The name Neil chose is trygatepass.com. It is not purchased here. Do not write it into the page, the paste, or an `og:url` until the site answers HTTPS on that name. Until DNS answers, the only host is the one Netlify assigns, and only after the site exists.
3. On that HTTPS origin, smoke the check. Paste a synthetic Decision Record and read **Valid**. Change one field and read **Tampered**. Open a same-party record and read **Rejected**. Press **Copy link**, open that URL, and read the same word. The link looks like `https://<that-host>/#gp=...`.

## WebAuthn, later

The desk ceremony stays on `http://localhost:4174`. The relying party id is `localhost`. `127.0.0.1` cannot complete it. The verify site does not run that ceremony.

If the desk is ever served on a public host, the relying party id has to be that host's name, not `localhost`. Do not change the local id until that host exists. A name in the cart is not a relying party.
