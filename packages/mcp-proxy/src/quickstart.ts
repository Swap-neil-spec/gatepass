import { createProxyGate, formatNote } from "./gate.js";
import { runSampleTool } from "./sample-server.js";

const REFUND = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };
const DENIED = { orderRef: "ORD-1002", amount: "4.00", currency: "USD" };

export function quickstartText(now = new Date().toISOString()): { ok: boolean; text: string } {
  const gate = createProxyGate();
  const later = new Date(Date.parse(now) + 1000).toISOString();
  const lines = [
    "GatePass first run. Sample data. Nothing is sent.",
    "The signer is the public sample key. Do not use it for a live payment.",
    "",
  ];
  const waiting = gate.review({ tool: "issue_refund", args: REFUND, now });
  lines.push("1. Challenge", waiting.message, "");
  if (!waiting.actionHash) return { ok: false, text: lines.join("\n") };

  const approved = gate.review({
    tool: "issue_refund",
    args: REFUND,
    now,
    decision: "approve",
    actionHash: waiting.actionHash,
  });
  lines.push("2. Approve", formatNote(approved));
  if (approved.status !== "approved" || !approved.forwardArgs || !approved.record) {
    return { ok: false, text: `${lines.join("\n")}\n` };
  }
  const ran = runSampleTool("issue_refund", approved.forwardArgs);
  lines.push(`Sample server: ${ran.text}`, "");

  const denied = gate.review({ tool: "issue_refund", args: DENIED, now, decision: "deny" });
  lines.push("3. Deny", formatNote(denied), "The Sample refund server was not called.", "");
  if (denied.status !== "denied" || denied.forwardArgs !== null) {
    return { ok: false, text: `${lines.join("\n")}\n` };
  }

  const held = gate.hold(approved.record, later);
  lines.push("4. Hold", formatNote(held), "");
  lines.push("Open the Verify link. No account. The check runs in the browser.");
  lines.push("Local does the same check at http://127.0.0.1:4173/ after npm run verify.");
  return { ok: held.ok, text: `${lines.join("\n")}\n` };
}
