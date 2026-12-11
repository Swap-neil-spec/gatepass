# @gatepass/receipt

Issue and check a GatePass Decision Record for one exact action.

The field set is the version 1 Decision Record. Extra fields fail the check. This package does not define a second file format.

Tool arguments are canonicalized with RFC 8785 (JCS) before the action hash. The WebAuthn challenge is that 32-byte hash followed by a nonce of 16 to 64 bytes.

`verifyDecision` returns `Valid`, `Tampered`, `Revoked`, or `Rejected`.

This package is Apache-2.0. It is not published yet.
