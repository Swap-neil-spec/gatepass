# Security model

This note describes what the current tree actually checks. It is not a certification and not a promise about a hosted service.

## Tool calls

The proxy sits in front of an MCP server you already run.

- If the gate throws, the call is denied. The upstream server is not asked to run the tool.
- Risky calls bind the exact arguments with canonical JSON and a sha256 action hash. A changed amount, account, or reference does not match.
- The approval page is on localhost. Its link carries a per-process secret. That secret is printed on stderr and is not placed in the tool result.
- A challenge expires after 5 minutes. An approval is single-use in that process. Restarting the process forgets unused challenges, so an old approval cannot be replayed after a restart either.
- Secret and nonce checks use a constant-time compare.
- Any `gatepassDecision`, `gatepassActionHash`, `gatepassNonce`, or other `gatepass*` field on a tool call is refused and logged. The tool is not run.
- Arguments larger than 8,192 characters, and MCP frames larger than 64 KiB, are refused.
- Stderr does not include argument values or the action hash. The approval link is the exception, and it is only on stderr.
- The child process is started with `shell: false`. The command and arguments are passed as an array. A NUL byte is refused.
- The default risky list is a name list. A money-shaped schema or a money-moving argument is also held: amount, currency, payee, recipient, iban, account, and writes whose path or body names refunds, payouts, transfers, charges, payment intents, or a bank account. A read is not held. GET, list, retrieve, and `readOnlyHint` are reads, even when another tool on the server moves money. A generic write whose target cannot be classified waits. A destructive tool waits unless the policy sets `destructiveHold` to false. `--default-deny` asks before every tool that is not a read and is not named in `--quiet`.
- `--policy` is checked before a call. A file that does not parse fails closed: no threshold skip and no budget. An amount at or above 10000.00 still needs two distinct keys when the file cannot be read. A budget grant is one signed approval for a count and a sum inside a window. Each later call has its own record and points at that grant. The same key cannot count twice. A large amount, at or above the policy line, needs every required signature on that call.
- The gate reads `tools/list` from the upstream server at startup and again on `notifications/tools/list_changed`. A call to a tool whose schema is not in that list is held. It is not forwarded.
- `--passkey-only` accepts a passkey and rejects an approval from the key file. Recommended when a tool moves money. The key file stays the default so the first command stays one step. A denial is still recorded.
- A live approval is signed by a passkey assertion over the action hash, or by an Ed25519 key created on first run and stored with mode 0600. The record states which method signed it. The public sample key is used only for Sample records, which are marked synthetic.
- Signature checks use `node:crypto` Ed25519 when Node provides it, and the pure JavaScript implementation otherwise. On 11 Nov 2026, verify of a 512-byte message on this machine was 1.095 ms before the switch and 0.086 ms after. A gated call that did not need a person moved from 7.717 ms p50 to 1.083 ms p50. The earlier review on another machine measured 1.549 ms and 0.121 ms for the same two verify implementations.

## Paths, tool definitions, mandates, and the witness

- Path-like arguments are resolved with `realpath` when the person is asked, and again before the tool runs. The approval page shows the resolved path. A symlink that moves, or a `..` segment that lands on a different file, does not match, and the tool is not run.
- `toolDefinitionHash` is the canonical name, description, and input schema from `tools/list`. A later list that hashes differently does not run under the old approval.
- A mandate is one passkey or Ed25519 signature over a scope: tools, an amount cap, a count, path prefixes, pinned tool definitions, and an expiry no later than 24 hours. The page default is the tool on screen, that call's amount, 5 uses, and 15 minutes. Calls inside the mandate are forwarded and each gets a record whose `mandateRef` is the mandate's payload hash. A call outside it asks again. The gate does not widen a prefix to a sibling directory.
- Decision records and checkpoints can be signed by a process that reads a witness key file. The gate process does not read that seed. It spawns `witness-sign.mjs` and keeps the public key and the signature.
- After each record, a configured witness stores a signed checkpoint of the log id, the sequence, and the first and latest payload hashes. Arguments are not in the checkpoint. The file witness and the git witness are local. Rekor and an RFC 3161 timestamp are optional and free. If the witness refuses the head, the tool is not run.
- The verifier must use the latest witness proof. An old checkpoint that the log holder still has is not the head.

## Records

A check shows Valid only when the signature matches, the record is not revoked, and the time check passes.

- A changed byte fails the signature. The page withholds the facts.
- Revoked means the signature still matches and the authority does not stand. Hold produces that state. The earlier signature is not rewritten.
- Decision records do not carry a permit expiry field. A record whose `at` time is more than two minutes in the future is not Valid. Receipts do carry `permitExpiresAt`. When the page checks a receipt, a permit at or before the current time is not Valid.
- The public sample key is accepted only in Sample mode, and only when the record is marked synthetic. The page says Sample. Production mode rejects that key. Do not use it for a live payment.

## Pages

`apps/www`, `apps/verify`, and `apps/signup` each ship `public/_headers` for Cloudflare. The policy sets a strict Content-Security-Policy, HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `frame-ancestors 'none'`, and a locked-down Permissions-Policy. Theme setup is an external script, so `script-src` does not allow inline scripts.

A shared record rides in the URL fragment (`#gp=`). The page reads that fragment in the browser. It is not sent to a server as part of the HTTP request.

## Waitlist

The access form accepts POST only.

- Email is trimmed, lowercased, and checked. The address is not echoed in the response.
- The body must be at most 4,096 bytes.
- A filled `website` field is treated as a bot. The response looks like success and nothing is stored.
- An `Origin` that is not on the allow list is refused. A configured blob or database store also refuses a missing `Origin`.
- Five tries per minute per address. The in-process limiter covers local and Netlify runs. `allowKv` is the Cloudflare KV path: the key is a hash of the address, not the address itself.
- Errors shown to the browser do not include the address or the storage setup.

## Supply chain

Dependencies are locked in `package-lock.json`. `gatepass-mcp` runtime dependencies are the two pinned `@noble` packages. The kit is bundled into that package so a fresh install does not fetch the private workspace. `files` allows `bin`, `dist`, and `README.md`. `private` stays true. `publishConfig` asks for restricted access and provenance, and this tree does not publish.

Dependabot and CodeQL workflows are in `.github`. CodeQL runs on each push. GitHub code scanning is not enabled here, so the SARIF file is checked in the job and is not uploaded.
