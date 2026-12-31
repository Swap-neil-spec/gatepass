# LinkedIn draft

DRAFT. Do not post without Neil's approval.

When an AI agent asks to move money or change a record, who approved it, and what exactly did they approve?

I built GatePass to answer that with a record anyone can check.

A person approves the exact arguments of a tool call with a passkey. GatePass signs a Decision Record for those arguments. Guard, a fail-closed MCP proxy, refuses to forward the call if the record is missing, changed, revoked, replayed, or bound to different arguments.

Later, anyone can verify the record offline:

npx gatepass-verify --sample

The code is open source: https://github.com/Swap-neil-spec/gatepass
The approver is live at https://usegatepass.com/approve/ with example requests.

If you work on agent security, human oversight, or audit trails, I would value your review. Issues labeled good first issue are a place to start contributing.
