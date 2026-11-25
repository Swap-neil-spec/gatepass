# Why not just...

25 November 2026. Short answers. The threat model is [THREAT_MODEL.md](THREAT_MODEL.md). The file format is [DECISION_RECORD.md](DECISION_RECORD.md).

## Why not just a sandbox?

Use a sandbox. GatePass sits on top of it. A sandbox limits how much damage one call can do. It does not record which person approved which arguments, which resolved path, or which tool definition. Anthropic's containment write-up, as reported publicly, cites 84% fewer permission prompts with an OS sandbox. That is a reason to sandbox. It is not a receipt.

## Why not just auto mode?

Use a classifier if you want one. It guesses. Apollo Research reported that the miss rate it measured fell from 12% to 7%. A miss is still a call that ran. A GatePass mandate is a signed limit: these tools, this amount, this count, until this time. The gate enforces it whether or not a model agrees. Someone else can check the record later.

## Why not just the vendor log?

Those logs are written and stored by the operator. A September 2026 preprint, arXiv 2609.30266, reported that 9 of 10 agent setups could edit or delete their own traces. A hash chain inside the same process still misses a cut-off tail and a replaced log. GatePass records are signed by a key the agent process does not hold, and the chain head is published to a witness outside that process. The check runs offline once the witness proof is fetched.

## Why not just provenance?

Provenance says who built or published a package. In a supply-chain incident, provenance can still name the person who published the package. That is not the same fact as which person approved a payment or a file write. GatePass records the second fact. npm provenance is how this package should ship when it is published. That is a property of the package, not of a call.

## Is this crypto?

No blockchain and no token. An Ed25519 signature, or a passkey assertion, over canonical JSON. The hash chain is a list of those records. It is not a currency.

## Why not just more prompts?

Anthropic's figure, widely repeated in public, is that users approve about 93% of Claude Code permission prompts. A prompt on every call is a rubber stamp. GatePass asks on consequential calls, and one signed mandate covers a scope you set. Anything outside that scope, or anything that changed after you signed, asks again.
