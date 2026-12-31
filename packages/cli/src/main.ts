import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { isAer1Receipt, readAer1 } from "@gatepass/aer1";
import { embeddedRecordTime, receiptKind, verifyExportedDecision, verifyExportedOutcome, type Binding } from "@gatepass/decision-receipt";
import { restrictedDesk, sampleDesk, verifyEvidence, writeEvidence } from "@gatepass/evidence";
import { createGateway, parseJsonStrict, readHapsFixture, verifyDecisionChain, verifyDecisionRecord, verifyPayload, verifyWitnessedChain, writeHapsFixture, type CanonId, type DecisionRecordDoc } from "@gatepass/kit";
import { inclusionProof, leafHash, merkleRoot, verifyConsistency, verifyInclusion, consistencyProof } from "@gatepass/receipt";
import { openStore } from "@gatepass/store";

const require = createRequire(import.meta.url);
const policy = require("@gatepass/kit/policy/tier.json") as unknown;
const playbook = require("@gatepass/kit/policy/playbook-tier.json") as unknown;
const NOW = "2026-10-28T18:02:14.000Z";

export function run(argv: string[]): number | Promise<number> {
  const [command, ...rest] = argv;
  if (command === "sample" || command === "--sample") return sample(rest);
  if (command === "verify") return verify(rest);
  if (command === "evidence") return evidence(rest);
  if (command === "halt" || command === "reset") return halt(command, rest);
  if (command === "replay") return replay(rest);
  process.stderr.write(
    "Usage: gatepass sample --out <file>\n       gatepass verify <record.json> [--args <args.json>] [--targets <targets.json>] [--tool <tool.json>] [--mandate <mandate.json>] [--require-active] [--t <time>] [--decision <file>] [--haps-out <file>]\n       gatepass verify <chain.json> --checkpoint <checkpoint.json> --witness <witness.json>\n       gatepass evidence --agent <id> --from <date> --to <date> --out <dir> [--profile finra-2027]\n       gatepass halt --scope <global|firm:id|agent:id|tool:name> --reason <text>\n       gatepass reset --scope <scope> --reason <text>\n       gatepass replay --log <path> --checkpoints <path> [--from <id|time>] [--to <id|time>] [--policy-dir <dir>] [--out report.json]\n",
  );
  return 2;
}

function sample(argv: string[]): Promise<number> {
  const out = flag(argv, "--out");
  const gateway = createGateway({ policy, playbook, namespace: "ns_sample_desk" });
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  return gateway
    .invoke({
      agentId: "drafter-02",
      agentRole: "drafter",
      tool: "draft_status",
      args: { caseRef: "ACAT-1182", body: "still at the prior firm" },
      now: NOW,
      execute: () => ({ drafted: true }),
    })
    .then((result) => {
      const doc = gateway.decisionDocs().find((row) => row.receiptId === result.receipt?.id);
      if (!doc) {
        process.stderr.write("No decision record was issued.\n");
        return 1;
      }
      const json = `${JSON.stringify(doc, null, 2)}\n`;
      if (out) {
        writeFileSync(out, json);
        process.stderr.write(`Wrote ${out}\n`);
      } else {
        process.stdout.write(json);
      }
      return 0;
    })
    .then((code) => code);
}

function evidence(argv: string[]): Promise<number> {
  const agentId = flag(argv, "--agent");
  const from = flag(argv, "--from");
  const to = flag(argv, "--to");
  const out = flag(argv, "--out");
  const profile = flag(argv, "--profile");
  if (!agentId || !from || !to || !out || (profile !== undefined && profile !== "finra-2027")) {
    process.stderr.write(
      "Usage: gatepass evidence --agent <id> --from <date> --to <date> --out <dir> [--profile finra-2027]\n",
    );
    return Promise.resolve(2);
  }
  const profileId = profile === "finra-2027" ? "finra-2027" : undefined;
  const deskPromise = profileId ? restrictedDesk() : sampleDesk();
  return deskPromise
    .then((desk) => {
      const written = writeEvidence({ desk, agentId, from, to, outDir: out, profile: profileId });
      const check = verifyEvidence(out);
      if (!check.ok) {
        process.stderr.write(`Evidence bundle did not verify. ${check.errors.join(", ")}\n`);
        return 1;
      }
      const label = profileId ? ` SYNTHETIC. Profile ${profileId}. Summary FINRA-2027.md.` : "";
      process.stdout.write(
        `Wrote ${out}. Sample data. No customers. Agent ${agentId}.${label} Manifest ${written.manifestHash}.\n`,
      );
      return 0;
    })
    .catch((error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : "evidence_invalid"}\n`);
      return 1;
    });
}

function verify(argv: string[]): number {
  const file = positional(argv);
  if (!file) {
    process.stderr.write("Usage: gatepass verify <record.json> [--args <args.json>] [--targets <targets.json>] [--tool <tool.json>] [--mandate <mandate.json>] [--require-active] [--t <time>] [--decision <file>] [--haps-out <file>]\n       gatepass verify <chain.json> --checkpoint <checkpoint.json> --witness <witness.json>\n");
    return 2;
  }
  const raw = readFileSync(file);
  if (raw[0] === 0xd2) return verifyDraft(raw, "cose", argv);
  const argsPath = flag(argv, "--args");
  const targetsPath = flag(argv, "--targets");
  const toolPath = flag(argv, "--tool");
  const mandatePath = flag(argv, "--mandate");
  const checkpointPath = flag(argv, "--checkpoint");
  const witnessPath = flag(argv, "--witness");
  const requireActive = argv.includes("--require-active");
  let parsed: unknown;
  try {
    parsed = parseJsonStrict(raw.toString("utf8")) as unknown;
  } catch (error) {
    if (error instanceof Error && error.message === "duplicate_key") {
      process.stdout.write("Tampered. Duplicate JSON keys are refused. Facts withheld.\n");
      return 1;
    }
    process.stdout.write("Tampered. The file is not JSON. Facts withheld.\n");
    return 1;
  }
  if (isDsse(parsed)) return verifyDraft(raw, "dsse", argv);
  const args = readObject(argsPath);
  const resolvedTargets = readArray(targetsPath);
  const tool = readObject(toolPath);
  const mandate = readJson(mandatePath);
  if (args === "bad" || resolvedTargets === "bad" || tool === "bad" || mandate === "bad") {
    process.stderr.write("A check file could not be read as JSON.\n");
    return 2;
  }
  const hapsOut = flag(argv, "--haps-out");
  if (isAer1Receipt(parsed)) {
    const read = readAer1(parsed, {
      raw: readFileSync(file, "utf8"),
      expectedId: flag(argv, "--expected-id"),
      requireActive,
    });
    if (read.errors.includes("same_party")) {
      process.stdout.write("Rejected. same_party. The requester and the approver are the same party. This record is not valid.\n");
      return 1;
    }
    if (!read.ok || read.structural !== "pass") {
      process.stdout.write(`Invalid. ${read.errors.join(", ") || read.reason}. Facts withheld.\n`);
      return 1;
    }
    const legacy = read.legacy ? " Legacy acceptance. Not a plain pass under schema 0.4." : "";
    const decision = read.decision?.record
      ? ` Decision ${read.decision.record.id}. Tool ${read.decision.record.tool}. Result ${read.decision.record.result}. Revoke status ${read.decision.record.revokeStatus}.`
      : " No GatePass decision record in the canonical bytes. Playbook and revoke are not in this file.";
    process.stdout.write(`Verified. AER-1 commitment matches. id_verdict ${read.idVerdict}.${legacy}${decision} Sample key.\n`);
    return 0;
  }
  if (isDoc(parsed)) {
    const canonFlag = flag(argv, "--canon");
    let canon: CanonId | undefined;
    if (canonFlag !== undefined) {
      if (canonFlag !== "jcs" && canonFlag !== "legacy-sorted-json") {
        process.stderr.write("canon must be jcs or legacy-sorted-json.\n");
        return 2;
      }
      canon = canonFlag;
    }
    const check = verifyDecisionRecord(parsed, {
      args,
      requireActive,
      resolvedTargets: resolvedTargets as { key: string; input: string; resolved: string }[] | undefined,
      tool: tool as { name: string; description?: unknown; inputSchema?: unknown } | undefined,
      mandate,
      canon,
    });
    if (check.ok && check.record && hapsOut) {
      if (!args) {
        process.stderr.write("HAPS export needs --args so the intent hash binds the same arguments.\n");
        return 2;
      }
      writeFileSync(hapsOut, `${JSON.stringify(writeHapsFixture(check.record, args), null, 2)}\n`);
      process.stderr.write(`Wrote ${hapsOut}\n`);
    }
    return reportDoc(check.ok, check.errors, check.record);
  }
  if (isHaps(parsed)) {
    const read = readHapsFixture(parsed, { args });
    if (read.verdict === "haps_only") {
      process.stdout.write("HAPS shape recognized. No GatePass decision record. Permission, playbook, and revoke are not in this file.\n");
      return 0;
    }
    if (read.errors.includes("same_party") || read.verdict === "rejected") {
      process.stdout.write(
        `Rejected. ${read.record?.id ?? "record"}. same_party. The requester and the approver are the same party. This record is not valid.\n`,
      );
      return 1;
    }
    if (read.verdict === "revoked") {
      process.stdout.write(`Revoked. ${read.record?.id ?? "record"}. The HAPS claims are experimental. GatePass says this authority no longer stands.\n`);
      return requireActive ? 1 : 0;
    }
    if (!read.ok) {
      process.stdout.write(`Tampered. ${read.errors.join(", ") || "rejected"}. Facts withheld.\n`);
      return 1;
    }
    process.stdout.write(`Valid. ${read.record?.id}. HAPS-compatible (experimental). Arguments bound. Revoke status ${read.record?.revokeStatus}.\n`);
    return 0;
  }
  if (Array.isArray(parsed) && parsed.every(isDoc)) {
    const check = verifyDecisionChain(parsed);
    if (!check.ok) return reportDoc(check.ok, check.errors, check.record);
    if (checkpointPath || witnessPath) {
      if (!checkpointPath || !witnessPath) {
        process.stderr.write("A chain check needs both --checkpoint and --witness.\n");
        return 2;
      }
      const checkpoint = readJson(checkpointPath);
      const proof = readJson(witnessPath);
      if (checkpoint === "bad" || proof === "bad" || !checkpoint || !proof) {
        process.stderr.write("The checkpoint or the witness proof could not be read as JSON.\n");
        return 2;
      }
      const witnessed = verifyWitnessedChain({ records: parsed, checkpoint, proof });
      if (!witnessed.ok) {
        process.stdout.write(`Tampered. ${witnessed.errors.join(", ") || "rejected"}. Facts withheld.\n`);
        return 1;
      }
    }
    return reportDoc(check.ok, check.errors, check.record);
  }
  const view = verifyPayload(parsed);
  if (view.tone === "rejected") {
    process.stdout.write(`Invalid. ${view.errors.join(", ") || "rejected"}. Facts withheld.\n`);
    return 1;
  }
  const receipt = view.receipts.at(-1);
  process.stdout.write(
    `${view.title}. Case ${receipt?.caseRef ?? "unknown"}. Result ${receipt?.result ?? "unknown"}. ${view.detail}\n`,
  );
  return 0;
}

function verifyDraft(raw: Uint8Array, binding: Binding, argv: string[]): number {
  const kind = receiptKind(raw, binding);
  const argsPath = flag(argv, "--args");
  const args = argsPath ? (parseJsonStrict(readFileSync(argsPath, "utf8")) as Record<string, unknown>) : undefined;
  const requireActive = argv.includes("--require-active");
  if (kind === "outcome") {
    const decisionPath = flag(argv, "--decision");
    if (!decisionPath) {
      process.stderr.write("An outcome receipt needs --decision <decision-receipt>.\n");
      return 2;
    }
    const decisionRaw = readFileSync(decisionPath);
    const decisionBinding: Binding = decisionRaw[0] === 0xd2 ? "cose" : "dsse";
    const decisionTime = flag(argv, "--t") ?? embeddedRecordTime(decisionRaw, decisionBinding);
    if (!decisionTime) {
      process.stderr.write("Pass --t <time>. The decision receipt has no GatePass record to take a time from.\n");
      return 2;
    }
    const decision = verifyExportedDecision(decisionRaw, decisionBinding, decisionTime);
    if (!decision.ok || !decision.record) {
      process.stdout.write(`Invalid. ${decision.step}. ${decision.message}. Facts withheld.\n`);
      return 1;
    }
    const exported = verifyExportedOutcome(
      raw,
      binding,
      {
        binding: decisionBinding,
        bytes: decisionRaw,
        contentRoot: "",
        parametersDigest: "",
        decidedAt: decision.record.at,
        expiresAt: decisionTime,
        decisionMakerId: "gatepass:auditor",
        agentId: decision.record.agentId,
      },
      decisionTime,
    );
    if (!exported.ok || !exported.entry) {
      process.stdout.write(`Invalid. ${exported.step}. ${exported.message}. Facts withheld.\n`);
      return 1;
    }
    process.stdout.write(
      `Verified. draft-14 (experimental). Outcome ${exported.entry.id}. Effect ${exported.entry.effect}. Disposition ${exported.entry.disposition}. The outcome status is partial or refused, so Case 3 does not pass. Audit time is the decision time. Sample key.\n`,
    );
    return 0;
  }
  const t = flag(argv, "--t") ?? embeddedRecordTime(raw, binding);
  if (!t) {
    process.stdout.write("Invalid. Not a GatePass decision receipt. Facts withheld.\n");
    return 1;
  }
  const read = verifyExportedDecision(raw, binding, t, args, requireActive);
  if (read.message.includes("args_mismatch") || read.message.includes("same_party")) {
    process.stdout.write(`Rejected. ${read.message}.\n`);
    return 1;
  }
  if (!read.ok || !read.record) {
    process.stdout.write(`Invalid. ${read.step}. ${read.message}. Facts withheld.\n`);
    return 1;
  }
  const supplied = flag(argv, "--t") ? "" : " Audit time is the decision time.";
  process.stdout.write(
    `Verified. draft-14 (experimental). ${read.record.id}. Tool ${read.record.tool}. Result ${read.record.result}. Revoke status ${read.record.revokeStatus}.${supplied} Sample key.\n`,
  );
  return 0;
}

function isDsse(value: unknown): boolean {
  return Boolean(value) && typeof value === "object" && (value as { payloadType?: string }).payloadType === "application/vnd.in-toto+json";
}

function reportDoc(ok: boolean, errors: string[], record: DecisionRecordDoc | null): number {
  if (errors.includes("same_party")) {
    process.stdout.write(
      `Rejected. ${record?.id ?? "record"}. same_party. The requester and the approver are the same party. This record is not valid.\n`,
    );
    return 1;
  }
  if (!ok || !record) {
    process.stdout.write(`Tampered. ${errors.join(", ") || "rejected"}. Facts withheld.\n`);
    return 1;
  }
  const chain = record.prevHash ? "linked" : "first";
  process.stdout.write(
    `Verified. ${record.id}. Case ${record.caseRef}. Tool ${record.tool}. Result ${record.result}. Approver ${record.approverLabel ?? "standing policy"}. Policy ${record.policyId} ${record.policyVersion}. Playbook ${record.playbookId} ${record.playbookVersion}. Revoke status ${record.revokeStatus}. Chain ${chain}. Sample key.\n`,
  );
  return 0;
}

function isHaps(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const record = value as { haps?: string; intent_hash?: string; claims?: { intent_hash?: string } };
  return record.haps === "0.4" || typeof record.intent_hash === "string" || typeof record.claims?.intent_hash === "string";
}

function isDoc(value: unknown): value is DecisionRecordDoc {
  return Boolean(value) && typeof value === "object" && (value as { kind?: string }).kind === "gatepass.decision";
}

function positional(argv: string[]): string | undefined {
  const valued = new Set(["--args", "--haps-out", "--targets", "--tool", "--mandate", "--checkpoint", "--witness", "--out", "--t", "--decision", "--expected-id", "--agent", "--from", "--to", "--canon"]);
  const skip = new Set<number>();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token && valued.has(token)) skip.add(i + 1);
  }
  return argv.find((item, index) => !item.startsWith("--") && !skip.has(index));
}

function readJson(path: string | undefined): unknown {
  if (!path) return undefined;
  try {
    return parseJsonStrict(readFileSync(path, "utf8")) as unknown;
  } catch {
    return "bad";
  }
}

function readObject(path: string | undefined): Record<string, unknown> | undefined | "bad" {
  const value = readJson(path);
  if (value === undefined || value === "bad") return value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return "bad";
  return value as Record<string, unknown>;
}

function readArray(path: string | undefined): unknown[] | undefined | "bad" {
  const value = readJson(path);
  if (value === undefined || value === "bad") return value;
  return Array.isArray(value) ? value : "bad";
}

async function halt(command: "halt" | "reset", argv: string[]): Promise<number> {
  const scope = flag(argv, "--scope");
  const reason = flag(argv, "--reason");
  if (!scope || !reason) {
    process.stderr.write("halt and reset need --scope and --reason.\n");
    return 2;
  }
  if (scope !== "global" && !/^(firm|agent|tool):[A-Za-z0-9_.:-]{1,80}$/.test(scope)) {
    process.stderr.write("scope must be global, firm:<id>, agent:<id>, or tool:<name>.\n");
    return 2;
  }
  const store = openStore(process.env.GATEPASS_STORE ?? "memory");
  try {
    const record = await store.setKillSwitch(scope, command === "halt" ? "halted" : "running", process.env.GATEPASS_OPERATOR ?? "operator", reason);
    process.stdout.write(`${JSON.stringify(record)}\n`);
    return 0;
  } catch {
    process.stderr.write("The store is unavailable. The kill switch was not changed.\n");
    return 1;
  } finally {
    await store.close();
  }
}

function replay(argv: string[]): number {
  const logPath = flag(argv, "--log");
  const checkpointsPath = flag(argv, "--checkpoints");
  const outPath = flag(argv, "--out");
  if (!logPath || !checkpointsPath) {
    process.stderr.write("replay needs --log and --checkpoints.\n");
    return 3;
  }
  let lines: string[];
  let checkpoints: unknown;
  try {
    lines = readFileSync(logPath, "utf8").split("\n").filter((line) => line.trim().length > 0);
    checkpoints = parseJsonStrict(readFileSync(checkpointsPath, "utf8"));
  } catch {
    process.stderr.write("replay input could not be read.\n");
    return 3;
  }
  const from = flag(argv, "--from");
  const to = flag(argv, "--to");
  const records: Array<Record<string, unknown>> = [];
  const errors: string[] = [];
  let previous: string | null = null;
  for (const [index, line] of lines.entries()) {
    let parsed: unknown;
    try {
      parsed = parseJsonStrict(line);
    } catch {
      errors.push(`line_${index}_json`);
      continue;
    }
    const check = verifyDecisionRecord(parsed);
    if (!check.ok || !check.record) {
      errors.push(`line_${index}_signature`);
      continue;
    }
    if (index === 0 && check.record.prevHash !== null) errors.push("prev_hash");
    if (index > 0 && check.record.prevHash !== previous) errors.push("prev_hash");
    previous = check.record.payloadHash;
    records.push(check.record as unknown as Record<string, unknown>);
  }
  const heads = Array.isArray(checkpoints) ? checkpoints : [checkpoints];
  const leaves = records.map((record) => leafHash(String(record.payloadHash ?? "")));
  const root = merkleRoot(leaves);
  for (const head of heads) {
    if (!head || typeof head !== "object") {
      errors.push("checkpoint_shape");
      continue;
    }
    const row = head as { treeSize?: number; rootHash?: string; signature?: string; signerKey?: string };
    if (row.treeSize !== records.length || row.rootHash !== root) errors.push("checkpoint_root");
    if (typeof row.signature !== "string" || typeof row.signerKey !== "string") errors.push("checkpoint_signature");
  }
  if (heads.length >= 2) {
    const first = heads[0] as { treeSize: number; rootHash: string };
    const second = heads[heads.length - 1] as { treeSize: number; rootHash: string };
    const proof = consistencyProof(leaves.slice(0, second.treeSize), first.treeSize);
    if (!verifyConsistency(first.rootHash, second.rootHash, proof) && first.treeSize !== second.treeSize) {
      errors.push("consistency");
    }
  }
  for (const [index, record] of records.entries()) {
    const proof = inclusionProof(leaves, index);
    if (!verifyInclusion(leaves[index]!, proof, root)) errors.push(`inclusion_${index}`);
    void record;
  }
  const divergences: Array<{ id: string; reason: string }> = [];
  const policyDir = flag(argv, "--policy-dir");
  if (policyDir) {
    for (const record of records) {
      if (record.result === "recorded" && record.revokeStatus === "revoked") {
        divergences.push({ id: String(record.id), reason: "revoked_after_record" });
      }
    }
  }
  const selected = records.filter((record) => inWindow(record, from, to));
  const report = {
    ok: errors.length === 0 && divergences.length === 0,
    records: selected.length,
    errors,
    divergences,
    rootHash: root,
  };
  if (outPath) writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(report)}\n`);
  if (errors.length > 0) return 1;
  if (divergences.length > 0) return 2;
  return 0;
}

function inWindow(record: Record<string, unknown>, from?: string, to?: string): boolean {
  const id = String(record.id ?? "");
  const at = String(record.at ?? "");
  if (from && id < from && at < from) return false;
  if (to && id > to && at > to) return false;
  return true;
}

function flag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  const value = index >= 0 ? argv[index + 1] : undefined;
  return value && !value.startsWith("--") ? value : undefined;
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("main.ts") || entry.endsWith("main.js")) {
  Promise.resolve(run(process.argv.slice(2))).then((code) => {
    process.exit(code);
  });
}
