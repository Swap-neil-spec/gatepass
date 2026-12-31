# Reddit draft

DRAFT. Do not post without Neil's approval. Read each subreddit's rules on self-promotion before posting.

## r/LocalLLaMA

Title: GatePass: open-source passkey approval bound to the exact arguments of an agent tool call, with an offline verifier

Body:

Local agents that call tools can still take actions you did not intend, and a general "allow this tool" prompt does not record the arguments.

GatePass puts a fail-closed MCP proxy in front of a tool server. A person approves the exact arguments with a passkey, and the approval is a signed Decision Record. If the arguments differ, the call is not forwarded.

Check a sample record offline:

npx gatepass-verify --sample

Repo: https://github.com/Swap-neil-spec/gatepass

The records in the repo are fixtures. Feedback on the format and on MCP client setup is welcome.

## r/MachineLearning

Title: [P] Measuring and recording human oversight of agent tool use: GatePass Decision Records

Body:

GatePass is an open-source system for human approval of AI agent tool calls. The approval is bound to the exact arguments with RFC 8785 JCS and an ES256 or Ed25519 signature, and stored as a Decision Record that a third party can verify offline.

Related paper: "Measuring Human Oversight in Agent Tool Use", AAAI 2027 workshop, https://openreview.net/forum?id=9F5VHfJVPD

Code: https://github.com/Swap-neil-spec/gatepass

I am looking for critique of the record format and the threat model: https://github.com/Swap-neil-spec/gatepass/blob/main/THREAT_MODEL.md
