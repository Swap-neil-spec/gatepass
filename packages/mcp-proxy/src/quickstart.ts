import { canonical } from "@gatepass/kit";
import { createProxyGate, formatNote } from "./gate.js";
import { runSampleTool } from "./sample-server.js";

const REFUND = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };
const DENIED = { orderRef: "ORD-1002", amount: "4.00", currency: "USD" };

export function quickstartText(now = new Date().toISOString()): { ok: boolean; text: string } {
  const gate = createProxyGate({ sample: true, listen: false, clock: () => now });
  const later = new Date(Date.parse(now) + 1000).toISOString();
  const lines = [
    "GatePass just walked through a Sample refund on this computer. Nothing was sent.",
    "The signer is the public sample key. Do not use it for a live payment.",
    "",
    "What happened",
  ];
  const waiting = gate.review({ tool: "issue_refund", args: REFUND, now });
  lines.push("1. A refund of 12.50 USD on order ORD-1001 was stopped. On a live run, a page opens on this computer and a person approves those exact arguments. This Sample run records that approval with the public sample key.");
  const secret = gate.sessionSecret();
  const open = gate.listPending(secret);
  const item = open?.find((row) => row.tool === "issue_refund" && canonical(row.clean) === canonical(REFUND));
  if (waiting.status !== "challenge" || !item) {
    lines.push("The Sample run stopped before approval.", "Next: npx gatepass-mcp");
    return { ok: false, text: `${lines.join("\n")}\n` };
  }
  const submitted = gate.submit(secret, { id: item.id, nonce: item.nonce, decision: "approve", method: "sample" });
  const approved = gate.review({ tool: "issue_refund", args: REFUND, now });
  if (!submitted.ok || approved.status !== "approved" || !approved.forwardArgs || !approved.record) {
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
  const deniedItem = gate.listPending(secret)?.find((row) => row.tool === "issue_refund" && canonical(row.clean) === canonical(DENIED));
  const deniedSubmit = deniedItem
    ? gate.submit(secret, { id: deniedItem.id, nonce: deniedItem.nonce, decision: "deny", method: "sample" })
    : { ok: false, message: "" };
  const denied = gate.review({ tool: "issue_refund", args: DENIED, now });
  lines.push("3. A second Sample refund, 4.00 USD on ORD-1002, was denied. The Sample refund server was not called.");
  if (deniedWait.status !== "challenge" || !deniedSubmit.ok || denied.status !== "denied" || denied.forwardArgs !== null) {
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
