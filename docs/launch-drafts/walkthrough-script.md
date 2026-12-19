# 60 to 90 second walkthrough script

DRAFT - AWAITING OWNER APPROVAL

0-10s: Show a tool call with no receipt. Guard refuses it. The tool counter stays at zero.
10-25s: A person approves the exact arguments on the approval page. The same call then runs once.
25-40s: Change one argument. The old receipt is Tampered. The tool is not called.
40-55s: Present the same receipt again. Replay is refused.
55-70s: Open the receipt in the offline verifier. Show Valid, then Tampered.
70-85s: Run `gatepass replay` on the log and the checkpoint. Show a clean report, then a modified line and exit code 1.
85-90s: Say the check is not a certification.
