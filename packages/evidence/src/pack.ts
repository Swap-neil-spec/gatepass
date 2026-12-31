import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { exportDecision, exportOutcome, jcsPlain, sha256, verifyExportedDecision, verifyExportedOutcome } from "@gatepass/decision-receipt";
import { toolsInRestrictedClass, verifyDecisionChain, verifyPermit, verifyRevocation } from "@gatepass/kit";
import { inclusionProof, leafHash, merkleRoot, verifyInclusion } from "@gatepass/receipt";
import { verifyOutcomeEntry } from "@gatepass/mcp-gatepass/sep2848";
import { checkFinra2027Bundle, finra2027Files } from "./finra2027.js";
import { FINRA_COLUMNS, REGULATOR_COLUMNS } from "./maps.js";
import { approverIds, type EvidenceDesk } from "./sample.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface EvidenceQuery {
  desk: EvidenceDesk;
  agentId: string;
  from: string;
  to: string;
  outDir: string;
  profile?: "finra-2027";
}

export function writeEvidence(query: EvidenceQuery): { manifestHash: string; files: string[] } {
  if (!DATE.test(query.from) || !DATE.test(query.to) || query.from > query.to) throw new Error("date_range");
  const permit = query.desk.permits.find((item) => item.agentId === query.agentId);
  if (!permit) throw new Error("agent_unknown");
  const decisions = query.desk.decisions.filter((row) => row.record.agentId === query.agentId && inRange(row.record.at, query.from, query.to));
  const decisionIds = new Set(query.desk.decisions.filter((row) => row.record.agentId === query.agentId).map((row) => row.record.id));
  const outcomes = query.desk.outcomes.filter((row) => row.decisionRecordId !== null && decisionIds.has(row.decisionRecordId) && inRange(row.at, query.from, query.to));
  const revocations = query.desk.revocations.filter((row) => (row.targetId === query.agentId || row.targetId === permit.id) && inRange(row.revokedAt, query.from, query.to));
  mkdirSync(query.outDir, { recursive: true });
  mkdirSync(join(query.outDir, "receipts"), { recursive: true });
  const files = new Map<string, Uint8Array>();
  const put = (name: string, bytes: Uint8Array) => files.set(name, bytes);
  put("README.txt", text(readme(query)));
  put(
    "owner.json",
    json({
      question: "Who owns this agent?",
      sample: true,
      firmId: query.desk.firmId,
      firmLabel: query.desk.firmLabel,
      approverIds: approverIds(query.desk.playbook),
      approverLabel: query.desk.approverLabel,
    }),
  );
  const touched = toolsInRestrictedClass(query.desk.playbook.tools);
  const scope: Record<string, unknown> = {
    question: "What is this agent allowed to do?",
    sample: true,
    playbook: {
      id: query.desk.playbook.id,
      name: query.desk.playbook.name,
      version: query.desk.playbook.version,
      policyId: query.desk.playbook.policyId,
      tools: query.desk.playbook.tools,
    },
    permit,
  };
  if (touched.length > 0) {
    scope.restrictedSystemClass = {
      classes: ["trading", "payment", "account_modification"],
      permitTouches: touched,
      rule: "A call to a tool in trading, payment, or account_modification is denied unless an exact-arg human Decision Record approves that call. Drifted arguments are rejected. A revocation stops a later call.",
    };
  }
  put("scope.json", json(scope));
  put(
    "agent.json",
    json({
      question: "Which agent is this?",
      sample: true,
      agentId: query.agentId,
      permitId: permit.id,
      namespaceId: query.desk.namespaceId,
      publicKey: permit.publicKey,
    }),
  );
  put(
    "revocations.json",
    json({
      question: "How is this agent stopped?",
      sample: true,
      revocations,
      revokedDecisions: decisions.filter((row) => row.record.revokeStatus === "revoked").map((row) => row.record.id),
    }),
  );
  put(
    "activity.json",
    json({
      question: "What did this agent do?",
      sample: true,
      from: query.from,
      to: query.to,
      decisions,
      outcomes,
    }),
  );
  const leaves = decisions.map((row) => leafHash(row.record.payloadHash));
  const rootHash = merkleRoot(leaves);
  put(
    "checkpoint.json",
    json({
      treeSize: leaves.length,
      rootHash,
      timestamp: `${query.to}T00:00:00.000Z`,
      proofs: leaves.map((_, index) => inclusionProof(leaves, index)),
    }),
  );
  put("finra-columns.json", json(FINRA_COLUMNS));
  put("regulator-columns.json", json(REGULATOR_COLUMNS));
  if (query.profile === "finra-2027") {
    const extra = finra2027Files(query);
    put("finra-2027.json", json(extra.machine));
    put("FINRA-2027.md", text(extra.markdown));
  }
  const built = new Map<string, ReturnType<typeof exportDecision>>();
  for (const row of decisions) {
    const dsse = exportDecision(row.record, row.args, "dsse");
    const cose = exportDecision(row.record, row.args, "cose");
    built.set(row.record.id, dsse);
    put(`receipts/${row.record.id}.dsse.json`, dsse.bytes);
    put(`receipts/${row.record.id}.cose`, cose.bytes);
  }
  for (const outcome of outcomes) {
    const decision = outcome.decisionRecordId ? built.get(outcome.decisionRecordId) : undefined;
    if (!decision) continue;
    put(`receipts/${outcome.id}.dsse.json`, exportOutcome(outcome, decision, "dsse"));
    const coseDecision = decisions.find((row) => row.record.id === outcome.decisionRecordId);
    if (!coseDecision) continue;
    const cose = exportDecision(coseDecision.record, coseDecision.args, "cose");
    put(`receipts/${outcome.id}.cose`, exportOutcome(outcome, cose, "cose"));
  }
  const listed = [...files.keys()].sort();
  const manifestBody: Record<string, unknown> = {
    kind: "gatepass.evidence",
    v: 1,
    sample: true,
    agentId: query.agentId,
    from: query.from,
    to: query.to,
    files: listed.map((name) => ({ name, sha256: sha256(files.get(name) as Uint8Array) })),
  };
  if (query.profile === "finra-2027") manifestBody.profile = "finra-2027";
  const manifest = json(manifestBody);
  const manifestHash = sha256(manifest);
  writeFileSync(join(query.outDir, "manifest.json"), manifest);
  writeFileSync(join(query.outDir, "MANIFEST.sha256"), `${manifestHash}  manifest.json\n`);
  for (const name of listed) {
    const target = join(query.outDir, name);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, files.get(name) as Uint8Array);
  }
  return { manifestHash, files: listed };
}

export function verifyEvidence(dir: string): { ok: boolean; errors: string[]; manifestHash: string } {
  const errors: string[] = [];
  const manifestPath = join(dir, "manifest.json");
  const manifestBytes = readFileSync(manifestPath);
  const manifestHash = sha256(manifestBytes);
  const hashLine = readFileSync(join(dir, "MANIFEST.sha256"), "utf8").trim();
  if (hashLine.split(/\s+/)[0] !== manifestHash) errors.push("manifest_hash");
  const manifest = JSON.parse(manifestBytes.toString("utf8")) as {
    sample?: boolean;
    files?: Array<{ name: string; sha256: string }>;
  };
  if (manifest.sample !== true) errors.push("not_sample");
  const files = manifest.files ?? [];
  for (const file of files) {
    const bytes = readFileSync(join(dir, file.name));
    if (sha256(bytes) !== file.sha256) errors.push(`hash:${file.name}`);
  }
  const activity = JSON.parse(readFileSync(join(dir, "activity.json"), "utf8")) as {
    decisions: Array<{ record: unknown; args: Record<string, unknown> }>;
    outcomes: unknown[];
  };
  if (activity.decisions.length > 0) {
    const chain = verifyDecisionChain(activity.decisions.map((row) => row.record));
    if (!chain.ok) errors.push(...chain.errors.map((error) => `chain:${error}`));
  }
  try {
    const checkpoint = JSON.parse(readFileSync(join(dir, "checkpoint.json"), "utf8")) as {
      treeSize: number;
      rootHash: string;
      proofs: Array<{ leafIndex: number; treeSize: number; siblings: string[] }>;
    };
    const leaves = activity.decisions.map((row) => leafHash(String((row.record as { payloadHash?: string }).payloadHash ?? "")));
    if (checkpoint.treeSize !== leaves.length || checkpoint.rootHash !== merkleRoot(leaves)) errors.push("checkpoint");
    checkpoint.proofs.forEach((proof, index) => {
      if (!verifyInclusion(leaves[index]!, proof, checkpoint.rootHash)) errors.push(`inclusion:${index}`);
    });
  } catch {
    errors.push("checkpoint");
  }
  for (const row of activity.decisions) {
    const record = row.record as { id?: string; at?: string };
    if (!record.id || !record.at) {
      errors.push("decision_shape");
      continue;
    }
    const dsse = verifyExportedDecision(readFileSync(join(dir, `receipts/${record.id}.dsse.json`)), "dsse", record.at, row.args);
    const cose = verifyExportedDecision(readFileSync(join(dir, `receipts/${record.id}.cose`)), "cose", record.at, row.args);
    if (!dsse.ok) errors.push(`dsse:${record.id}:${dsse.step}`);
    if (!cose.ok) errors.push(`cose:${record.id}:${cose.step}`);
  }
  for (const outcome of activity.outcomes) {
    const checked = verifyOutcomeEntry(outcome);
    if (!checked.ok || !checked.entry?.decisionRecordId) {
      errors.push("outcome");
      continue;
    }
    const row = activity.decisions.find((item) => (item.record as { id?: string }).id === checked.entry?.decisionRecordId);
    if (!row) {
      errors.push("outcome_decision");
      continue;
    }
    const record = row.record as { id: string; at: string };
    const dsseDecision = exportDecision(row.record, row.args, "dsse");
    const coseDecision = exportDecision(row.record, row.args, "cose");
    const dsse = verifyExportedOutcome(readFileSync(join(dir, `receipts/${checked.entry.id}.dsse.json`)), "dsse", dsseDecision, record.at);
    const cose = verifyExportedOutcome(readFileSync(join(dir, `receipts/${checked.entry.id}.cose`)), "cose", coseDecision, record.at);
    if (!dsse.ok) errors.push(`outcome-dsse:${dsse.step}`);
    if (!cose.ok) errors.push(`outcome-cose:${cose.step}`);
  }
  const revocations = JSON.parse(readFileSync(join(dir, "revocations.json"), "utf8")) as { revocations: unknown[] };
  for (const revocation of revocations.revocations) {
    if (!verifyRevocation(revocation)) errors.push("revocation");
  }
  const scope = JSON.parse(readFileSync(join(dir, "scope.json"), "utf8")) as { permit: unknown & { id?: string } };
  const agent = JSON.parse(readFileSync(join(dir, "agent.json"), "utf8")) as { permitId: string };
  if (!verifyPermit(scope.permit)) errors.push("permit");
  if (scope.permit.id !== agent.permitId) errors.push("permit_mismatch");
  const readme = readFileSync(join(dir, "README.txt"), "utf8");
  if (!readme.includes("SAMPLE DATA")) errors.push("sample_label");
  if (!readme.includes("No customers")) errors.push("customer_label");
  errors.push(...checkFinra2027Bundle(dir, files.map((file) => file.name)));
  return { ok: errors.length === 0, errors, manifestHash };
}

function inRange(stamp: string, from: string, to: string): boolean {
  const day = stamp.slice(0, 10);
  return day >= from && day <= to;
}

function json(value: unknown): Uint8Array {
  return Buffer.from(`${jcsPlain(value)}\n`, "utf8");
}

function text(value: string): Uint8Array {
  return Buffer.from(value.endsWith("\n") ? value : `${value}\n`, "utf8");
}

function readme(query: EvidenceQuery): string {
  const lines = [
    "SAMPLE DATA",
    "Synthetic Demo BD. No customers. No client records.",
    `Agent ${query.agentId}. From ${query.from} to ${query.to}.`,
    "This directory is an integrity aid. It is not a books-and-records program, not a FINRA 3260 program, and not a 17a-4 opinion.",
    "owner.json names the firm and the playbook approver. scope.json is the playbook and the permit. agent.json is the agent identity.",
    "revocations.json is how the agent is stopped. activity.json is the Decision Record and outcome chain in the date window.",
    "receipts/ holds draft-14 decision and outcome receipts for those records. The audit time used when checking a bundled receipt is that decision's own time.",
    "finra-columns.json reuses the BD/RIA field map, including the Rule 3260 row. regulator-columns.json is the generic map.",
    "MANIFEST.sha256 is the SHA-256 of manifest.json. manifest.json lists the SHA-256 of every other file except itself and this hash file.",
  ];
  if (query.profile === "finra-2027") {
    lines.push(
      "Profile finra-2027. FINRA-2027.md is the one-page summary. finra-2027.json is the machine crosswalk.",
      "The crosswalk is mapped to FINRA's 2027 Oversight Report effective practices. It is not a certification and it is not a statement that a practice is met.",
      "SYNTHETIC.",
    );
  }
  lines.push(query.desk.note);
  return lines.join("\n");
}
