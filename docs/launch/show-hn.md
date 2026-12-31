# Show HN draft

DRAFT. Do not post without Neil's approval.

Title: Show HN: GatePass, passkey approval bound to the exact arguments of an AI agent tool call

URL: https://github.com/Swap-neil-spec/gatepass

Text:

GatePass asks a person to approve the exact arguments of an AI agent tool call, then signs a Decision Record for those arguments.

The problem I wanted to address is that "allow this tool?" does not record which amount, recipient, or account the person saw. If the arguments change after approval, the approval no longer describes what runs.

How it works:

- Arguments are canonicalized with RFC 8785 JCS and hashed.
- The approver signs the action hash plus a nonce with a passkey.
- A fail-closed MCP proxy, Guard, forwards the call only if the record is Valid and matches the tool and arguments.
- Anyone can check the record later, offline: npx gatepass-verify --sample

The repository includes the approver PWA, the proxy, TypeScript and Python hooks, test vectors, and the verifier. The records in the repository are fixtures. There are no customers and no certification.

I would like feedback on the Decision Record format and on where this should sit in an agent stack.

https://usegatepass.com
