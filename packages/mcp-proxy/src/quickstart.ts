import { createProxyGate, formatNote } from "./gate.js";
import { runSampleTool } from "./sample-server.js";

const REFUND = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };
const DENIED = { orderRef: "ORD-1002", amount: "4.00", currency: "USD" };

export function quickstartText(now = new Date().toISOString()): { ok: boolean; text: string } {
  const gate = createProxyGate();
  const later = new Date(Date.parse(now) + 1000).toISOString();
  const lines = [
    "GatePass just walked through a Sample refund on this computer. Nothing was sent.",
    "The signer is the public sample key. Do not use it for a live payment.",
    "",
    "What happened",
  ];
  const waiting = gate.review({ tool: "issue_refund", args: REFUND, now });
  lines.push("1. An agent asked to refund 12.50 USD on order ORD-1001. GatePass stopped the call and asked a person to approve those exact arguments.");
  if (!waiting.actionHash || !waiting.nonce || waiting.status !== "challenge") {
    lines.push("The Sample run stopped before approval.", "Next: npx gatepass-mcp");
    return { ok: false, text: `${lines.join("\n")}\n` };
  }

  const approved = gate.review({
    tool: "issue_refund",
    args: REFUND,
    now,
    decision: "approve",
    actionHash: waiting.actionHash,
    nonce: waiting.nonce,
  });
  if (approved.status !== "approved" || !approved.forwardArgs || !approved.record) {
    lines.push("The Sample approval did not complete.", approved.message, "Next: npx gatepass-mcp");
    return { ok: false, text: `${lines.join("\n")}\n` };
  }
  const ran = runSampleTool("issue_refund", approved.forwardArgs);
  if (!ran.text.includes("Nothing was sent")) {
    lines.push("The Sample refund server did not confirm that nothing was sent.", "Next: npx gatepass-mcp");
    return { ok: false, text: `${lines.join("\n")}\n` };
  }
  lines.push("2. The person approved. The Sample refund server ran. Nothing was sent.");

  const deniedWait = gate.review({ tool: "issue_refund", args: DENIED, now });
  const denied = gate.review({
    tool: "issue_refund",
    args: DENIED,
    now,
    decision: "deny",
    actionHash: deniedWait.actionHash ?? "",
    nonce: deniedWait.nonce ?? "",
  });
  lines.push("3. A second Sample refund, 4.00 USD on ORD-1002, was denied. The Sample refund server was not called.");
  if (denied.status !== "denied" || denied.forwardArgs !== null) {
    lines.push("The denial did not stick.", "Next: npx gatepass-mcp");
    return { ok: false, text: `${lines.join("\n")}\n` };
  }

  const held = gate.hold(approved.record, later);
  lines.push("4. The approved record was held. A later check says Revoked. The earlier signature still matches. The authority does not stand.");
  if (!held.ok || !held.verifyUrl) {
    lines.push(formatNote(held), "Next: npx gatepass-mcp");
    return { ok: false, text: `${lines.join("\n")}\n` };
  }
  lines.push(
    "",
    "Open this link to check the held record. No account. The check runs in the browser.",
    held.verifyUrl,
    "",
    "Next: npx gatepass-mcp config",
  );
  return { ok: true, text: `${lines.join("\n")}\n` };
}
