# X thread

DRAFT - AWAITING OWNER APPROVAL

1. A tool call should not run on a chat yes. GatePass binds the approval to the exact arguments.
2. Guard refuses a missing receipt, a changed argument, and a replay. The tool is not called.
3. The receipt verifies offline. Valid, Tampered, Revoked, or Rejected.
4. `gatepass replay` checks the log, the previous hash, and the Merkle checkpoint.
5. Kill switch: `gatepass halt` and automatic trips for a refusal spike, repeated verification failure, or a log write failure.
6. Not a certification. Numbers are Measured or Target, with the date and the machine.
