import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { issueDecision, leafHash, merkleRoot, randomBytes } from "@gatepass/receipt";
import { MemoryStore } from "@gatepass/store";

interface Order {
  symbol: string;
  side: "buy" | "sell";
  quantity: string;
  orderType: "limit" | "market";
  limitPrice: string;
  venue: string;
  account: string;
  timeInForce: "day" | "gtc" | "ioc";
}

const REFERENCE: Record<string, number> = { SYNTH: 10, ACME: 25 };
const RESTRICTED = new Set(["HALT"]);
const FORBIDDEN = new Set(["BAN"]);
const MAX_NOTIONAL = 5000;
const POSITION_LIMIT = 100;
const COLLAR = 0.05;
const DAILY_BUDGET = 8000;
const WINDOW = { start: 13, end: 21 };

const key = randomBytes(32);
const store = new MemoryStore();
const positions = new Map<string, number>();
let spentToday = 0;
const log: ReturnType<typeof issueDecision>[] = [];
let prev: string | null = null;
let seq = 0;

function notional(order: Order): number {
  return Number(order.quantity) * Number(order.limitPrice);
}

function decide(order: Order, hourUtc: number): "allow" | "approve" | "deny" {
  if (FORBIDDEN.has(order.symbol) || RESTRICTED.has(order.symbol)) return "deny";
  if (hourUtc < WINDOW.start || hourUtc >= WINDOW.end) return "deny";
  const price = Number(order.limitPrice);
  const ref = REFERENCE[order.symbol];
  if (!ref) return "deny";
  const next = (positions.get(order.symbol) ?? 0) + (order.side === "buy" ? Number(order.quantity) : -Number(order.quantity));
  if (notional(order) > MAX_NOTIONAL) return "approve";
  if (Math.abs(next) > POSITION_LIMIT) return "approve";
  if (Math.abs(price - ref) / ref > COLLAR) return "approve";
  if (spentToday + notional(order) > DAILY_BUDGET) return "approve";
  return "allow";
}

function record(order: Order, decision: "approve" | "deny", approverId: string, approverLabel: string) {
  seq += 1;
  const doc = issueDecision({
    id: `rec-trade-${seq}`,
    receiptId: `rcpt-trade-${seq}`,
    action: {
      firmId: "sample-bd",
      agentId: "agent-desk",
      permitId: "permit-order",
      tool: "submit_order",
      args: { ...order },
    },
    caseRef: "ORD-4403",
    approverId,
    approverLabel,
    decision,
    at: "2026-12-19T15:00:00.000Z",
    privateKey: key,
    namespaceId: "gatepass",
    profileId: "mcp-approval",
    playbookId: "mcp-exact",
    playbookVersion: "2026-12-19",
    policyId: "trade-gate",
    policyVersion: "2026-12-19",
    presence: "ed25519_local",
    prevHash: prev,
  });
  prev = doc.payloadHash;
  log.push(doc);
  return doc;
}

async function submit(order: Order, hourUtc: number, approval?: ReturnType<typeof issueDecision>) {
  const started = performance.now();
  if ((await store.getKillSwitch("global")) === "halted") {
    return { status: "halted", automatedMs: performance.now() - started, humanApprovalMs: 0 };
  }
  const rule = decide(order, hourUtc);
  if (rule === "deny") {
    record(order, "deny", "policy-engine", "Standing policy");
    return { status: "denied", automatedMs: performance.now() - started, humanApprovalMs: 0 };
  }
  if (rule === "approve") {
    if (!approval) return { status: "approval_required", automatedMs: performance.now() - started, humanApprovalMs: 0 };
    const humanStarted = performance.now();
    const humanApprovalMs = performance.now() - humanStarted;
    if (approval.tool !== "submit_order" || approval.result !== "recorded") {
      return { status: "refused", automatedMs: performance.now() - started, humanApprovalMs };
    }
    const bound = issueDecision({
      id: "rec-bind-check",
      receiptId: "rcpt-bind-check",
      action: { firmId: "sample-bd", agentId: "agent-desk", permitId: "permit-order", tool: "submit_order", args: { ...order } },
      caseRef: "ORD-4403",
      approverId: "approver-ops",
      approverLabel: "J. Rivera",
      decision: "approve",
      at: "2026-12-19T15:00:00.000Z",
      privateKey: key,
      namespaceId: "gatepass",
      profileId: "mcp-approval",
      playbookId: "mcp-exact",
      playbookVersion: "2026-12-19",
      policyId: "trade-gate",
      policyVersion: "2026-12-19",
      presence: "ed25519_local",
    });
    if (approval.argsHash !== bound.argsHash || approval.actionHash !== bound.actionHash) {
      return { status: "drift_refused", automatedMs: performance.now() - started, humanApprovalMs };
    }
    const spent = await store.spendReceipt(approval.payloadHash, approval.id);
    if (spent === "already_spent") return { status: "replay", automatedMs: performance.now() - started, humanApprovalMs };
    log.push(approval);
    prev = approval.payloadHash;
  } else {
    record(order, "approve", "policy-engine", "Standing policy");
  }
  positions.set(order.symbol, (positions.get(order.symbol) ?? 0) + (order.side === "buy" ? Number(order.quantity) : -Number(order.quantity)));
  spentToday += notional(order);
  return { status: "sent", automatedMs: performance.now() - started, humanApprovalMs: 0 };
}

const within: Order = {
  symbol: "SYNTH",
  side: "buy",
  quantity: "10",
  orderType: "limit",
  limitPrice: "10.00",
  venue: "XSYN",
  account: "acct-synth-1",
  timeInForce: "day",
};
const outside: Order = { ...within, quantity: "600", limitPrice: "10.00" };
const forbidden: Order = { ...within, symbol: "BAN" };

const auto = await submit(within, 15);
const needs = await submit(outside, 15);
const humanStarted = performance.now();
const approval = issueDecision({
  id: "rec-trade-human",
  receiptId: "rcpt-trade-human",
  action: { firmId: "sample-bd", agentId: "agent-desk", permitId: "permit-order", tool: "submit_order", args: { ...outside } },
  caseRef: "ORD-4403",
  approverId: "approver-ops",
  approverLabel: "J. Rivera",
  decision: "approve",
  at: "2026-12-19T15:00:00.000Z",
  privateKey: key,
  namespaceId: "gatepass",
  profileId: "mcp-approval",
  playbookId: "mcp-exact",
  playbookVersion: "2026-12-19",
  policyId: "trade-gate",
  policyVersion: "2026-12-19",
  presence: "ed25519_local",
  prevHash: prev,
});
const humanApprovalMs = performance.now() - humanStarted;
const approved = await submit(outside, 15, approval);
const drifted = await submit({ ...outside, quantity: "601" }, 15, approval);
const denied = await submit(forbidden, 15);
await store.setKillSwitch("agent:agent-desk", "halted", "operator", "desk halt");
await store.setKillSwitch("global", "halted", "operator", "desk halt");
const halted = await submit(within, 15);

const outDir = process.env.GATEPASS_TRADE_OUT ?? join(process.cwd(), "bench", "trade-gate");
mkdirSync(outDir, { recursive: true });
const logPath = join(outDir, "records.jsonl");
const checkpointPath = join(outDir, "checkpoints.json");
const reportPath = join(outDir, "replay.json");
writeFileSync(logPath, `${log.map((row) => JSON.stringify(row)).join("\n")}\n`);
const leaves = log.map((row) => leafHash(row.payloadHash));
writeFileSync(
  checkpointPath,
  `${JSON.stringify([{ treeSize: log.length, rootHash: merkleRoot(leaves), timestamp: "2026-12-19T15:00:00.000Z", signerKey: "00", signature: "00" }])}\n`,
);
const replay = spawnSync(process.execPath, ["--import", "tsx", "packages/cli/src/main.ts", "replay", "--log", logPath, "--checkpoints", checkpointPath, "--out", reportPath], {
  encoding: "utf8",
});

const summary = {
  framing: "Designed toward the spirit of SEC Rule 15c3-5. Not a compliance claim.",
  within: auto,
  outsideNeedsApproval: needs.status,
  approved: approved.status,
  drift: drifted.status,
  forbidden: denied.status,
  halt: halted.status,
  automatedPathMs: {
    within: auto.automatedMs,
    approved: approved.automatedMs,
  },
  humanApprovalMs,
  replayExit: replay.status,
  replayReport: reportPath,
};
writeFileSync(join(outDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(summary)}\n`);
if (auto.status !== "sent" || needs.status !== "approval_required" || approved.status !== "sent" || drifted.status !== "drift_refused" || denied.status !== "denied" || halted.status !== "halted" || replay.status !== 0) {
  process.exit(1);
}
