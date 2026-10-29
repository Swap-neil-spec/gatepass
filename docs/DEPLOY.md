# Hosting, later

Nothing in this repo is deployed. There is no public URL. Do not treat a laptop page as a hosted demo.

When a public HTTPS link is needed, the intended host is Netlify. That work is deferred. This note is not a deploy, and it does not ask anyone to run a host command today.

Run the product locally:

```bash
npm install
npm test
npm run signup
npm run verify
npm run tier
```

Signup is http://127.0.0.1:4175. Verify is http://127.0.0.1:4173. The Tier desk is http://127.0.0.1:4174.

`GATEPASS_VERIFY_URL` and `GATEPASS_TIER_URL` can point the signup buttons at those pages later. Until a host exists, leave them unset and use the local commands. The waitlist on a laptop is `apps/signup/data/waitlist.jsonl`, which git ignores.

A database for the list, if one is added later, stays out of git. No connection string belongs in this repo.
