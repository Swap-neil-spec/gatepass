export const GUIDE = [
  {
    title: "An agent is asking",
    body: "pay_clerk_01 wants to send a wire of $250.00 to Synthetic Vendor. You are approving that one request. It is not a standing permission to send money later.",
  },
  {
    title: "The amount is exact",
    body: "$250.00 is part of the signature. $250.01 is a different request. A passkey for one amount does not cover the other.",
  },
  {
    title: "Your passkey signs it",
    body: "This phone checks the signature on the device. Nothing is sent to a bank. You can deny the same request.",
  },
] as const;

export const DEMO_LINES = [
  "GatePass approver",
  "",
  "An example request from pay_clerk_01 is waiting.",
  "Wire $250.00 to Synthetic Vendor. This expires 17 Dec 2026.",
  "The amount is exact. $250.01 would be a different request.",
  "Nothing is sent.",
  "",
  "Open http://localhost:4177",
  "Use localhost, not the 127.0.0.1 address printed below.",
  "1. Read the short introduction.",
  "2. Open the $250.00 wire.",
  "3. Approve with the passkey on this computer.",
  "",
  "Press Ctrl+C to stop.",
] as const;
