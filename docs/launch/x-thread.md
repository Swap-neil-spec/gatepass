# X thread draft

DRAFT. Do not post without Neil's approval.

1/ AI agents can move money and change records. A prompt that says "allow this tool?" does not record which arguments the person saw.

GatePass binds a human approval to the exact arguments and signs a Decision Record.

https://github.com/Swap-neil-spec/gatepass

2/ The approver sees the exact tool and arguments and signs them with a passkey. The signature covers the RFC 8785 JCS hash of those arguments, plus a nonce.

3/ Guard, a fail-closed MCP proxy, forwards the call only when the record is Valid, names the same tool, binds the same arguments, and has not been spent.

4/ Anyone can check a record later, offline, with no account:

npx gatepass-verify --sample

5/ Try the approver: https://usegatepass.com/approve/

The requests there are examples. Contributors are welcome: https://github.com/Swap-neil-spec/gatepass/blob/main/CONTRIBUTING.md
