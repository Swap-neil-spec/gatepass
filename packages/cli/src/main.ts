import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { isAer1Receipt, readAer1 } from "@gatepass/aer1";
import { createGateway, readHapsFixture, verifyDecisionChain, verifyDecisionRecord, verifyPayload, verifyWitnessedChain, writeHapsFixture, type DecisionRecordDoc } from "@gatepass/kit";

const require = createRequire(import.meta.url);
const policy = require("@gatepass/kit/policy/tier.json") as unknown;
const playbook = require("@gatepass/kit/policy/playbook-tier.json") as unknown;
const NOW = "2026-10-28T18:02:14.000Z";

export function run(argv: string[]): number | Promise<number> {
  const [command, ...rest] = argv;
  if (command === "sample" || command === "--sample") return sample(rest);
  if (command === "verify") return verify(rest);
  process.stderr.write("Usage: gatepass-verify --sample [--out <file>]\n       gatepass-verify verify <record.json> [--args <args.json>] [--targets <targets.json>] [--tool <tool.json>] [--mandate <mandate.json>] [--require-active]\n       gatepass-verify verify <chain.json> --checkpoint <checkpoint.json> --witness <witness.json>\n");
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

function verify(argv: string[]): number {
  const file = positional(argv);
  if (!file) {
    process.stderr.write("Usage: gatepass-verify verify <record.json> [--args <args.json>] [--targets <targets.json>] [--tool <tool.json>] [--mandate <mandate.json>] [--require-active]\n       gatepass-verify verify <chain.json> --checkpoint <checkpoint.json> --witness <witness.json>\n");
    return 2;
  }
  const argsPath = flag(argv, "--args");
  const targetsPath = flag(argv, "--targets");
  const toolPath = flag(argv, "--tool");
  const mandatePath = flag(argv, "--mandate");
  const checkpointPath = flag(argv, "--checkpoint");
  const witnessPath = flag(argv, "--witness");
  const requireActive = argv.includes("--require-active");
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
  } catch {
    process.stdout.write("Tampered. The file is not JSON. Facts withheld.\n");
    return 1;
  }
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
    const check = verifyDecisionRecord(parsed, {
      args,
      requireActive,
      resolvedTargets: resolvedTargets as { key: string; input: string; resolved: string }[] | undefined,
      tool: tool as { name: string; description?: unknown; inputSchema?: unknown } | undefined,
      mandate,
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
  const valued = new Set(["--args", "--haps-out", "--targets", "--tool", "--mandate", "--checkpoint", "--witness", "--out"]);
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
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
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
