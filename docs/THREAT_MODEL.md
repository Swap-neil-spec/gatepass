# Threat model

25 November 2026. This is the check a reviewer can hold the record to. It is not a pentest and not a promise that a novel attack fails. Wiz's write-up of GhostApproval describes one pattern this table is built for: a person was asked to approve an edit to a project file, and the write followed a symlink to `~/.ssh/authorized_keys`. [GhostApproval](https://www.wiz.io/blog/ghostapproval-a-trust-boundary-gap-in-ai-coding-assistants).

| Attack | What GatePass binds | What it does not cover | If it fails |
| --- | --- | --- | --- |
| The dialog shows one path and the write follows a symlink to another | The real path after symlink resolution, taken again at execution | A path the tool hides in a field this gate does not treat as a path | The call is not forwarded. The verifier says Tampered if the resolved path does not match `targetHash`. |
| The MCP server changes the tool name's description or schema after approval | SHA-256 of the canonical tool name, description, and input schema at approval | A server that runs different code behind an unchanged schema | The call is not forwarded. The verifier says Tampered on `tool_definition`. |
| The amount, account, or other argument changes after approval | SHA-256 of the canonical arguments, and the action hash | Meaning that is not in the arguments | The old approval does not apply. A changed byte is Tampered. |
| A mandate is used for a higher amount, another tool, a path outside its prefix, or after it expires | The signed mandate: tools, amount cap, count, path prefixes, tool-definition hashes, expiry | A person who sets the cap wider than they meant | The gate asks again. A record that points at a different mandate is Tampered. |
| The agent edits, deletes, or replaces its own log | Each record is signed by a key held outside the agent process. Records are hash-chained with a sequence number. | A witness the operator can also rewrite, if that is the witness you chose | A bad signature is Tampered. A broken link or a gap in `seq` fails the chain. |
| The tail of the log is cut off, or an old log is replayed | The latest chain head, sequence, and log id, signed and stored by the witness | A verifier that trusts a checkpoint the agent handed it, instead of the latest witness proof | The witness check says Tampered (`truncated`, `head_mismatch`, or `witness_mismatch`). |
| The same approval is replayed for a second execution | The approval is single use for a consequential call | Two different argument sets, which are two decisions | The second call is refused. |
| Prompt injection | Nothing in the model. The gate sees the tool call that came out. | The text that convinced the model to ask | GatePass does not stop prompt injection. It makes the consequential call require a bound decision. |
| A sandbox escape, a stolen passkey, or a stolen witness key | The record still shows what was signed | The stolen credential itself | A stolen signer can approve as that signer. Revoke the record. Rotate the key. |

## What a witness stores

The witness stores a signed checkpoint: the log id, the sequence number, the first payload hash, and the latest payload hash. It does not store tool arguments. File and git witnesses keep that checkpoint locally. Rekor (`https://rekor.sigstore.dev`) and an RFC 3161 timestamp (`https://freetsa.org/tsr`) are the free network options. Tests inject the transport and do not call those hosts.

The gate process does not read the witness private key. A separate process signs, and the gate keeps only the public key and the signature.

## Honest limits

GatePass does not replace a sandbox, a network policy, or a vendor's own access control. It does not prove a bank moved money. `would_have_sent` means the gate forwarded the call. Skipped checks are not passes.
