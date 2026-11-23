# Readiness

Checked 9 Nov 2026 on this checkout. The package name is `gatepass-mcp`. `private` is still `true`. Nothing here was published, and the repository was not made public.

## Walkthroughs

### A developer on Claude Desktop

Steps that were run:

1. `npm run build -w gatepass-mcp`
2. `npm pack -w gatepass-mcp`
3. Install that tarball in an empty directory with Node v22.23.4 and, separately, Node v20.20.2.
4. `npx gatepass-mcp`
5. `npx gatepass-mcp config`
6. `npx gatepass-mcp --help`
7. `npx gatepass-mcp -- node server.js` against a one-file MCP server written for the check.

What happened: the first command finished in 320ms on Node 22 and 300ms on Node 20. It printed a Sample refund of 12.50 USD on ORD-1001, a denied second Sample refund, a hold, and one `https://verify.usegatepass.com/#gp=` link. `config` printed the Claude Desktop JSON. The proxy command answered `initialize`.

Friction: `npx gatepass-mcp` does not resolve from the public registry while the package stays private. The README says that. Claude Desktop was not opened, so the config file was not saved in the app and the app was not quit and reopened.

Fix in this tree: the packed bin is plain JavaScript with a `#!/usr/bin/env node` shebang. The kit is bundled. Runtime dependencies are the two pinned `@noble` packages. A CI job packs and runs the same commands on Node 20 and Node 22.

Unverified: launching Claude Desktop on macOS or Windows.

### An engineer using the OpenAI Agents SDK

Steps that were run:

1. `npm test -w gatepass-mcp`, which runs `examples/quickstarts/gate-call.ts`.
2. Read [docs/quickstarts/openai-agents.md](quickstarts/openai-agents.md).

What happened: `beginApproval` stops the call and does not hand back a usable approval secret. A changed amount does not forward. A matching approve forwards once. A second approve does not forward.

Friction: `@openai/agents` is not installed here. The `needsApproval` and `state.approve` lines are from the human-in-the-loop guide checked on 9 Nov 2026. They were not executed.

Fix in this tree: approval is recorded from the page on this computer. `finishApproval` matches the exact arguments and does not accept a copied secret. The gate still fails closed when the arguments do not match.

Unverified: installing `@openai/agents` and running a refund through that SDK.

### Someone opening a verify link

Steps that were run in a browser against the local pages:

1. Open `http://127.0.0.1:4173/` with no fragment.
2. Read the four words on the page: Valid, Invalid, Held, Revoked.
3. Choose "Open the sample".
4. Open a held Sample record from `npx gatepass-mcp` by putting its `#gp=` fragment on the local page.

What happened: the empty page says "Paste a link, or try the sample." The sample says Valid and Sample. The held record says Revoked, and the line says the signature still matches and the public sample key signed it. The record stayed in the fragment.

Friction: the printed link points at `https://verify.usegatepass.com`. This checkout does not deploy that host, so the new sentences were checked locally, not on the public host.

Unverified: the public verify host after a deploy.

## Publish checklist

| Check | Result | Evidence |
| --- | --- | --- |
| Fresh install, Node 22 | Pass | `node scripts/fresh-install.mjs` after `npm pack -w gatepass-mcp`. `fresh install ok in 320ms`. One verify link. |
| Fresh install, Node 20 | Pass | Same script with Node v20.20.2. `fresh install ok in 300ms`. |
| `npx gatepass-mcp`, `config`, `--help`, and `-- node server.js` | Pass | The fresh-install script runs those commands and exits 0. |
| First run under 60 seconds, one verify link, plain language | Pass | 320ms and 300ms. Output includes "Nothing was sent" and exactly one `https://verify.usegatepass.com/#gp=` link. |
| Package stays private | Pass | Packed `package.json` has `"name": "gatepass-mcp"` and `"private": true`. |
| `npm test` | Pass | `npm test` then `npm run dogfood` after the verify button rename. `smoke ok 2026-11-09T22:54:34.370Z`. |
| `npm audit --audit-level=moderate` | Pass | `npm install` reported `found 0 vulnerabilities`. |
| GitHub `test` and `fresh-install` | Pass | Run `42716688346` on commit `b15c1fe`. Node 20, Node 22, and `npm test` passed. |
| GitHub CodeQL upload | Not available | Code scanning is not enabled on this private repository. The workflow now runs the queries and fails if the SARIF file contains a result. It does not upload. |
| App typecheck and production build | Pass | `npm run build -w @gatepass/www`, `@gatepass/verify`, and `@gatepass/signup` exited 0. |
| One primary action, copyable install line, empty verify state | Pass | Browser check on local www, verify, and signup. Desktop and a 390px wide viewport. The only primary button on the home page was "Copy install line". |
| Held Sample link says Revoked and Sample | Pass | Local verify with the `#gp=` fragment from a first run. |
| Claude Desktop, Cursor, VS Code, Claude Code launched | Unverified | Config JSON was printed. The apps were not opened. |
| OpenAI Agents SDK, LangGraph, Vercel AI SDK, CrewAI executed | Unverified | The shared GatePass calls were tested. Those SDKs were not installed. |
| Public hosts show this UI | Unverified | No deploy from this checkout. |
| `npm publish` | Not done | `private` remains true. Do not publish from this tree. |
| Disclosure contact in SECURITY.md | Open | The contact line is a placeholder. Fill it in before the repository is shared. |

## Still in the way of publishing

- The package is private and is not on npm. `npx gatepass-mcp` from the registry will fail until someone publishes it on purpose.
- The repository is private.
- SECURITY.md has no contact yet.
- The sample key is public. It is labeled Sample and rejected in production mode. It is not a live signer.
- Client apps and the framework SDKs above were not launched.
- The public sites were not deployed from this checkout, so the header file and the new sentences are not on those hosts yet.
