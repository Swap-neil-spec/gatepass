import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { issueDecision, randomBytes, leafHash, merkleRoot } from "@gatepass/receipt";

const dir = mkdtempSync(join(tmpdir(), "gatepass-replay-"));
const key = randomBytes(32);
function record(id: string, prev: string | null) {
  return issueDecision({
    id,
    receiptId: `rcpt-${id}`,
    action: { firmId: "sample-bd", agentId: "agent-desk", permitId: "permit-wire", tool: "send_wire", args: { amount: "1.00" } },
    caseRef: "WIRE-4401",
    approverId: "approver-ops",
    approverLabel: "J. Rivera",
    decision: "approve",
    at: "2026-12-11T16:20:00.000Z",
    privateKey: key,
    namespaceId: "gatepass",
    profileId: "mcp-approval",
    playbookId: "mcp-exact",
    playbookVersion: "2026-12-11",
    policyId: "mcp-exact",
    policyVersion: "2026-12-11",
    presence: "ed25519_local",
    prevHash: prev,
  });
}

const first = record("rec-replay-1", null);
const second = record("rec-replay-2", first.payloadHash);
const log = join(dir, "records.jsonl");
const checkpoints = join(dir, "checkpoints.json");
function writeClean() {
  writeFileSync(log, `${JSON.stringify(first)}\n${JSON.stringify(second)}\n`);
  const leaves = [leafHash(first.payloadHash), leafHash(second.payloadHash)];
  writeFileSync(checkpoints, `${JSON.stringify([{ treeSize: 2, rootHash: merkleRoot(leaves), timestamp: "2026-12-19T00:00:00.000Z", signerKey: "00", signature: "00" }])}\n`);
}

function run(): number {
  const result = spawnSync(process.execPath, ["--import", "tsx", "packages/cli/src/main.ts", "replay", "--log", log, "--checkpoints", checkpoints], {
    encoding: "utf8",
  });
  return result.status ?? 1;
}

writeClean();
assert.equal(run(), 0);

writeClean();
const modified = JSON.parse(JSON.stringify(first)) as { approverLabel: string };
modified.approverLabel = "Other";
writeFileSync(log, `${JSON.stringify(modified)}\n${JSON.stringify(second)}\n`);
assert.equal(run(), 1);

writeClean();
writeFileSync(log, `${JSON.stringify(first)}\n`);
assert.equal(run(), 1);

writeClean();
writeFileSync(log, `${JSON.stringify(second)}\n${JSON.stringify(first)}\n`);
assert.equal(run(), 1);

writeClean();
writeFileSync(log, `${JSON.stringify(first)}\n`);
assert.equal(run(), 1);

writeClean();
const head = JSON.parse(readFileSync(checkpoints, "utf8")) as Array<{ rootHash: string }>;
head[0]!.rootHash = "00".repeat(32);
writeFileSync(checkpoints, `${JSON.stringify(head)}\n`);
assert.equal(run(), 1);

process.stdout.write("replay tamper tests ok\n");
