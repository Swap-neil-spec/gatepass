# LinkedIn technical post

DRAFT - AWAITING OWNER APPROVAL

GatePass records one decision for one tool call. The signed receipt names the tool and the argument hash. Guard checks that receipt before it forwards the call.

If the arguments change, the old receipt fails. If the same receipt is presented twice, the second call is refused. If the store or the decision log cannot be written, the call is refused.

A reviewer can verify a receipt without an account. Replay reconstructs the log and the checkpoint. The Trade Gate showcase binds symbol, side, quantity, order type, limit price, venue, account, and time in force. The policy is designed toward the spirit of SEC Rule 15c3-5. It is not a compliance claim.

Latency figures are labeled Measured with the date, Node version, and CPU.
