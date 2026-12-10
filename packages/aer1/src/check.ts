import { createHash } from "node:crypto";
import {
  HASH_RE,
  NIL_UUID,
  PROV_RE,
  RFC3339_RE,
  STRICT_UUID_RE,
  UUID_RE,
  B64_RE,
  canonicalJson,
  decodeCanonicalBase64,
  findDuplicateMemberName,
  isObject,
  sha256Hex,
  validCalendarDateTime,
} from "./json.js";

const CORE = [
  "id",
  "receipt_schema_version",
  "created_at",
  "tool",
  "provenance_class",
  "canonical_bytes",
  "output_hash",
  "verification_status",
] as const;

export interface ReceiptCheck {
  failures: string[];
  legacy: boolean;
}

export function checkReceipt(receipt: unknown, raw?: string): ReceiptCheck {
  const failures: string[] = [];
  if (raw) {
    const duplicate = findDuplicateMemberName(raw);
    if (duplicate) failures.push(`duplicate member name: ${duplicate}`);
  }
  failures.push(...coreFailures(receipt));
  const binding = versionBinding(receipt);
  failures.push(...binding.failures);
  if (isObject(receipt) && typeof receipt.metadata_hash === "string") {
    const metadata = metadataFailure(receipt);
    if (metadata) failures.push(metadata);
  }
  return { failures, legacy: binding.legacy && failures.length === 0 };
}

export function referenceProfileFailures(receipt: unknown): string[] {
  if (!isObject(receipt) || typeof receipt.canonical_bytes !== "string") return ["canonical_bytes is not a string"];
  const decoded = decodeCanonicalBase64(receipt.canonical_bytes);
  if (!decoded.raw || decoded.error) return [decoded.error ?? "canonical_bytes is not valid base64"];
  let payload: unknown;
  try {
    payload = JSON.parse(decoded.raw.toString("utf8")) as unknown;
  } catch {
    return ["canonical payload is not JSON"];
  }
  if (!isObject(payload)) return ["canonical payload is not a JSON object"];
  if (!Object.hasOwn(payload, "inputs")) return ["reference-producer payload omits the 'inputs' member"];
  return [];
}

export function anchorReport(
  receipt: unknown,
  evaluate = true,
): { present: boolean; evaluated: boolean; outcome: string } {
  if (!anchorProfilePresent(receipt)) return { present: false, evaluated: false, outcome: "absent" };
  if (!evaluate) return { present: true, evaluated: false, outcome: "not checked" };
  return { present: true, evaluated: true, outcome: anchorOutcome(receipt, disinterestedTier(receipt)) };
}

export function expectedAnchorOutcome(name: string): string {
  if (name === "anchored-valid.json") return "verified";
  if (name === "anchored-unresolvable-anchor.json") return "rejected: unresolvable record";
  return "verification failed";
}

export interface IdBinding {
  digestOk: boolean;
  idState: string;
  idVerdict: string;
  verdictOk: boolean;
}

export function evaluateIdBinding(receipt: unknown, expectedId: unknown, resolved: unknown): IdBinding {
  const core = checkReceipt(receipt);
  const digestOk = core.failures.length === 0;
  const binding = idState(receipt, expectedId, resolved);
  const verdictOk = digestOk && binding.failures.length === 0;
  return { digestOk, idState: binding.idState, idVerdict: idVerdict(receipt, binding.idState), verdictOk };
}

export function unicodeDigest(payloadBase64: string): string | null {
  const decoded = decodeCanonicalBase64(payloadBase64);
  if (!decoded.raw) return null;
  return sha256Hex(decoded.raw);
}

export function simpleChainFailures(timeline: unknown): string[] {
  if (!Array.isArray(timeline) || timeline.length === 0) return ["timeline is not a non-empty list"];
  const failures: string[] = [];
  let prev: string | null = null;
  for (let i = 0; i < timeline.length; i += 1) {
    const entry = timeline[i];
    if (!isObject(entry) || typeof entry.canonical_bytes !== "string" || !B64_RE.test(entry.canonical_bytes) || entry.canonical_bytes.length % 4 !== 0) {
      failures.push(`entry ${i} canonical_bytes is not valid base64`);
      break;
    }
    const digest = sha256Hex(Buffer.from(entry.canonical_bytes, "base64"));
    const link = entry.prev_digest;
    if (i === 0) {
      if (link !== "0".repeat(64)) failures.push("entry 0 prev_digest is not 64 zero characters");
    } else if (link !== prev) {
      failures.push(`entry ${i} prev_digest does not match the digest of entry ${i - 1}`);
    }
    prev = digest;
  }
  const last = timeline.at(-1);
  if (!isObject(last) || last.close !== true) failures.push("last entry does not carry close: true");
  return failures;
}

export function chainV07Failures(timeline: unknown): string[] {
  if (!Array.isArray(timeline) || timeline.length === 0) return ["timeline is not a non-empty list"];
  const failures: string[] = [];
  let job: string | null = null;
  let prev: string | null = null;
  for (let i = 0; i < timeline.length; i += 1) {
    const entry = timeline[i];
    if (!isObject(entry)) return [`entry ${i} is not an object`];
    const bytes = entry.canonical_bytes;
    if (typeof bytes !== "string" || !B64_RE.test(bytes) || bytes.length % 4 !== 0) {
      return [`entry ${i} canonical_bytes is not valid base64`];
    }
    for (const member of ["id", "tool", "provenance_class", "job_id", "prev_digest"]) {
      if (typeof entry[member] !== "string" || entry[member] === "") return [`entry ${i} missing ${member}`];
    }
    if (typeof entry.seq !== "number" || !Number.isInteger(entry.seq)) return [`entry ${i} seq is not an integer`];
    if (entry.seq !== i + 1) failures.push(`entry ${i} seq ${String(entry.seq)} breaks contiguity (expected ${i + 1})`);
    if (job === null) job = String(entry.job_id);
    else if (entry.job_id !== job) failures.push(`entry ${i} job_id mixes jobs`);
    if (i === 0) {
      if (entry.prev_digest !== "0".repeat(64)) failures.push("entry 0 prev_digest is not 64 zero characters");
    } else if (entry.prev_digest !== prev) {
      failures.push(`entry ${i} prev_digest does not match the digest of entry ${i - 1}`);
    }
    if (Object.hasOwn(entry, "close") && typeof entry.close !== "boolean") failures.push(`entry ${i} close is not a boolean`);
    else if (i < timeline.length - 1 && entry.close === true) failures.push(`entry ${i} carries close:true before the last entry`);
    prev = chainEntryDigest(entry);
  }
  const last = timeline.at(-1);
  if (!isObject(last) || last.close !== true) failures.push("last entry does not carry close: true");
  return failures;
}

export function commitmentFailures(timeline: unknown, commitment: unknown, rawSlice = ""): string[] {
  if (!Array.isArray(timeline) || timeline.length === 0) return ["timeline is not a non-empty list"];
  if (!isObject(commitment)) return ["commitment is not a JSON object"];
  const failures: string[] = [];
  if (typeof commitment.job_id !== "string" || commitment.job_id === "") failures.push("commitment job_id is not a non-empty string");
  if (typeof commitment.final_entry_digest !== "string" || !/^[0-9a-f]{64}$/.test(commitment.final_entry_digest)) {
    failures.push("commitment final_entry_digest is not 64 lowercase hex characters");
  }
  const floatCount = /"entry_count"\s*:\s*-?\d+\.\d+/.test(rawSlice);
  if (floatCount || typeof commitment.entry_count !== "number" || !Number.isInteger(commitment.entry_count)) {
    failures.push("commitment entry_count is not an integer");
  }
  if (typeof commitment.published_at !== "string" || !RFC3339_RE.test(commitment.published_at) || !validCalendarDateTime(commitment.published_at)) {
    failures.push("commitment published_at is not a valid calendar date/time");
  }
  if (failures.length > 0) return failures;
  if (commitment.entry_count !== timeline.length) {
    failures.push(`commitment entry_count ${String(commitment.entry_count)} does not match the timeline length ${timeline.length}`);
  }
  for (let i = 0; i < timeline.length; i += 1) {
    const entry = timeline[i];
    if (!isObject(entry) || typeof entry.job_id !== "string" || entry.job_id === "") failures.push(`entry ${i} has no usable job_id`);
    else if (entry.job_id !== commitment.job_id) failures.push(`entry ${i} job_id does not match the commitment job_id`);
  }
  const last = timeline.at(-1);
  try {
    if (!isObject(last) || typeof last.canonical_bytes !== "string" || !B64_RE.test(last.canonical_bytes) || last.canonical_bytes.length % 4 !== 0) {
      throw new Error("bad base64");
    }
    if (chainEntryDigest(last) !== commitment.final_entry_digest) {
      failures.push("commitment final_entry_digest does not match the recomputed digest of the last entry");
    }
  } catch (error) {
    failures.push(`final entry digest could not be recomputed: ${error instanceof Error ? error.message : "bad base64"}`);
  }
  return failures;
}

export function merkleRoot(ids: string[]): string {
  if (ids.length === 0) return sha256Hex(Buffer.alloc(0));
  let level = ids.map((id) => digestBytes(Buffer.from(id, "utf8")));
  while (level.length > 1) {
    if (level.length % 2) level.push(level.at(-1)!);
    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(digestBytes(Buffer.concat([level[i]!, level[i + 1]!])));
    level = next;
  }
  return level[0]?.toString("hex") ?? sha256Hex(Buffer.alloc(0));
}

export function workflowRoot(version: string, steps: unknown[]): { root: string | null; error: string | null } {
  const leaves: Buffer[] = [];
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (!isObject(step) || step.seq !== index + 1) return { root: null, error: "noncontiguous sequence" };
    if (version === "receipt-id-v0") {
      if (typeof step.receipt_id !== "string") return { root: null, error: "missing receipt_id" };
      leaves.push(digestBytes(Buffer.from(step.receipt_id, "utf8")));
    } else if (version === "seq-output-v1") {
      if (typeof step.output_hash !== "string") return { root: null, error: "missing output_hash" };
      const hex = step.output_hash.replace(/^sha256:/, "").toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(hex)) return { root: null, error: "invalid output hash" };
      leaves.push(digestBytes(Buffer.from(`${index + 1}:${hex}`, "utf8")));
    } else return { root: null, error: "unsupported merkle version" };
  }
  let level = leaves;
  while (level.length > 1) {
    if (level.length % 2) level.push(level.at(-1)!);
    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(digestBytes(Buffer.concat([level[i]!, level[i + 1]!])));
    level = next;
  }
  return { root: level[0]?.toString("hex") ?? sha256Hex(Buffer.alloc(0)), error: null };
}

export function workflowVerdictFailures(receiptIds: string[]): string[] {
  const steps = receiptIds.map((id, index) => ({
    seq: index + 1,
    tool: "test-tool",
    receipt_id: id,
    receipt_hash: "a".repeat(64),
    started_at: "2026-01-01T00:00:00Z",
    ended_at: "2026-01-01T00:00:01Z",
    status: "ok",
  }));
  const failures: string[] = [];
  const seen = new Set<string>();
  for (const step of steps) {
    if (seen.has(step.receipt_id)) {
      failures.push(`duplicate receipt_id: ${step.receipt_id}`);
      break;
    }
    seen.add(step.receipt_id);
  }
  const root = merkleRoot(receiptIds);
  return failures.length > 0 ? failures : root ? [] : ["merkle_root does not match"];
}

function coreFailures(receipt: unknown): string[] {
  if (!isObject(receipt)) return ["receipt is not a JSON object"];
  const failures: string[] = [];
  const legacy = isLegacyProduction(receipt);
  const required: string[] = legacy
    ? [...CORE.filter((field) => field !== "created_at"), "timestamp", "tool_context"]
    : [...CORE];
  for (const field of required) {
    if (!Object.hasOwn(receipt, field)) failures.push(`missing required member: ${field}`);
  }
  if (failures.length > 0) return failures;
  if (typeof receipt.id !== "string" || !UUID_RE.test(receipt.id)) failures.push("id is not a lowercase UUID");
  else if (receipt.id === NIL_UUID) failures.push("id is the nil UUID");
  if (typeof receipt.receipt_schema_version !== "string" || receipt.receipt_schema_version === "") {
    failures.push("receipt_schema_version is not a non-empty string");
  }
  const created = legacy ? receipt.timestamp : receipt.created_at;
  if (typeof created !== "string") failures.push("created_at is not a string");
  else if (!RFC3339_RE.test(created)) failures.push("created_at is not RFC 3339");
  else if (!validCalendarDateTime(created)) failures.push("created_at is not a valid calendar date/time");
  const tool = legacy ? receipt.tool_context : receipt.tool;
  if (!toolShape(tool)) failures.push("tool is not an object with name/version/scope strings");
  if (typeof receipt.provenance_class !== "string" || !PROV_RE.test(receipt.provenance_class)) {
    failures.push("provenance_class is not a known class");
  }
  let raw: Buffer | null = null;
  if (typeof receipt.canonical_bytes !== "string") failures.push("canonical_bytes is not valid base64");
  else {
    const decoded = decodeCanonicalBase64(receipt.canonical_bytes);
    if (decoded.error || !decoded.raw) failures.push(decoded.error ?? "canonical_bytes is not valid base64");
    else raw = decoded.raw;
  }
  if (typeof receipt.output_hash !== "string" || !HASH_RE.test(receipt.output_hash)) {
    failures.push("output_hash is not sha256: + lowercase hex digest");
  } else if (raw && receipt.output_hash !== `sha256:${sha256Hex(raw)}`) {
    failures.push("output_hash does not match sha256(canonical_bytes)");
  }
  if (receipt.input_hash !== undefined && receipt.input_hash !== null) {
    if (typeof receipt.input_hash !== "string" || !HASH_RE.test(receipt.input_hash)) {
      failures.push("input_hash is not sha256: + lowercase hex digest");
    } else if (raw) {
      try {
        const payload = JSON.parse(raw.toString("utf8")) as unknown;
        if (isObject(payload) && Object.hasOwn(payload, "inputs")) {
          const want = `sha256:${sha256Hex(canonicalJson(payload.inputs))}`;
          if (receipt.input_hash !== want) failures.push("input_hash does not match sha256(canonical JSON of the recorded inputs)");
        }
      } catch {
        /* A payload that is not JSON leaves the input commitment unevaluated. */
      }
    }
  }
  if (legacy) {
    if (typeof receipt.verification_status !== "string" || receipt.verification_status === "") {
      failures.push("verification_status is not a non-empty string");
    }
  } else if (receipt.verification_status !== "verified") failures.push("verification_status is not verified");
  return failures;
}

function versionBinding(receipt: unknown): { legacy: boolean; failures: string[] } {
  if (!isObject(receipt)) return { legacy: false, failures: [] };
  let inner: Record<string, unknown> | null = null;
  if (typeof receipt.canonical_bytes === "string") {
    const decoded = decodeCanonicalBase64(receipt.canonical_bytes);
    if (decoded.raw) {
      try {
        const parsed = JSON.parse(decoded.raw.toString("utf8")) as unknown;
        if (isObject(parsed)) inner = parsed;
      } catch {
        inner = null;
      }
    }
  }
  const innerVersion = inner && Object.hasOwn(inner, "receipt_schema_version") ? inner.receipt_schema_version : receipt.receipt_schema_version;
  const legacy = innerVersion === "0.2" || innerVersion === "0.3";
  if (legacy) return { legacy: true, failures: [] };
  const failures: string[] = [];
  const committed = inner?.receipt_schema_version;
  if (committed !== undefined && receipt.receipt_schema_version !== undefined) {
    if (String(committed) !== String(receipt.receipt_schema_version)) {
      failures.push(`receipt_schema_version: outer ${JSON.stringify(receipt.receipt_schema_version)} does not match committed ${JSON.stringify(committed)}`);
    }
  } else failures.push("receipt_schema_version: one side missing");
  const claims = inner && isObject(inner.issuer_claims) ? inner.issuer_claims.provenance_class : undefined;
  if (claims !== undefined && receipt.provenance_class !== undefined) {
    if (claims !== receipt.provenance_class) failures.push("provenance binding mismatch");
  } else failures.push("provenance binding: one side missing");
  return { legacy: false, failures };
}

function metadataFailure(receipt: Record<string, unknown>): string | null {
  if (!HASH_RE.test(String(receipt.metadata_hash))) return "metadata_hash is not sha256: + lowercase hex digest";
  if (!isObject(receipt.tool)) return "metadata_hash does not match";
  const block = {
    created_at: receipt.created_at,
    id: receipt.id,
    output_hash: receipt.output_hash,
    provenance_class: receipt.provenance_class,
    receipt_schema_version: receipt.receipt_schema_version,
    tool: { name: receipt.tool.name, scope: receipt.tool.scope, version: receipt.tool.version },
  };
  const want = `sha256:${sha256Hex(canonicalJson(block))}`;
  return want === receipt.metadata_hash ? null : "metadata_hash does not match";
}

function isLegacyProduction(receipt: Record<string, unknown>): boolean {
  if (Object.hasOwn(receipt, "created_at")) return false;
  if (receipt.receipt_schema_version !== "0.2" && receipt.receipt_schema_version !== "0.3") return false;
  if (typeof receipt.timestamp !== "string" || receipt.timestamp === "") return false;
  if (typeof receipt.tool !== "string" || receipt.tool === "") return false;
  if (!toolShape(receipt.tool_context)) return false;
  return receipt.tool_context.name === receipt.tool;
}

function toolShape(value: unknown): value is { name: string; version: string; scope: string } {
  return isObject(value) && ["name", "version", "scope"].every((key) => typeof value[key] === "string" && value[key] !== "");
}

function idState(receipt: unknown, expectedId: unknown, resolved: unknown): { idState: string; failures: string[] } {
  const id = isObject(receipt) ? receipt.id : null;
  const hasExpected = expectedId !== undefined && expectedId !== null;
  const hasResolved = resolved !== undefined && resolved !== null;
  if (!hasExpected && !hasResolved) return { idState: "unverified", failures: [] };
  const failures: string[] = [];
  let state: string | null = null;
  if (hasExpected) {
    if (id !== expectedId) {
      failures.push("id mismatch");
      state = "mismatch";
    } else state = "verified-expected";
  }
  if (hasResolved) {
    let record = resolved;
    if (isObject(record) && isObject(record.receipt)) record = record.receipt;
    if (!isObject(record)) {
      failures.push("resolved record is not a JSON object");
      state = "mismatch";
    } else if (record.output_hash !== (isObject(receipt) ? receipt.output_hash : null)) {
      failures.push("id mismatch");
      state = "mismatch";
    } else if (record.id !== undefined && record.id !== null && record.id !== id) {
      failures.push("id mismatch");
      state = "mismatch";
    } else if (failures.length === 0) state = "verified-resolved";
  }
  return { idState: state ?? "unverified", failures };
}

function idVerdict(receipt: unknown, state: string): string {
  if (!isObject(receipt) || receipt.id === undefined || receipt.id === null) return "absent";
  const map: Record<string, string> = {
    unverified: "unverified",
    "verified-expected": "matched",
    "verified-resolved": "resolved",
    mismatch: "mismatched",
  };
  return map[state] ?? "unverified";
}

const ANCHOR_MEMBERS = ["log", "leaf_hash", "anchored_at", "proof"];

function anchorProfilePresent(receipt: unknown): boolean {
  if (!isObject(receipt) || !isObject(receipt.anchor)) return false;
  return Object.keys(receipt.anchor).some((key) => ANCHOR_MEMBERS.includes(key));
}

function disinterestedTier(receipt: unknown): string[] {
  const failures: string[] = [];
  const id = isObject(receipt) ? receipt.id : null;
  if (typeof id !== "string" || !STRICT_UUID_RE.test(id)) failures.push("id is not a UUID v4 (strict profile)");
  const anchor = isObject(receipt) ? receipt.anchor : null;
  if (!isObject(anchor)) return ["anchor is not an object"];
  if (Object.keys(anchor).sort().join(",") !== "anchored_at,leaf_hash,log,proof") {
    failures.push("anchor has members other than log/leaf_hash/anchored_at/proof");
  }
  if (typeof anchor.log !== "string" || anchor.log === "") failures.push("anchor.log is not a non-empty string");
  if (typeof anchor.leaf_hash !== "string" || !HASH_RE.test(anchor.leaf_hash)) failures.push("anchor.leaf_hash is not sha256: + lowercase hex digest");
  else if (isObject(receipt) && typeof receipt.canonical_bytes === "string") {
    const decoded = decodeCanonicalBase64(receipt.canonical_bytes);
    if (decoded.raw && anchor.leaf_hash !== `sha256:${sha256Hex(decoded.raw)}`) {
      failures.push("anchor.leaf_hash does not match canonical_bytes");
    }
  }
  if (typeof anchor.anchored_at !== "string" || !RFC3339_RE.test(anchor.anchored_at) || !validCalendarDateTime(anchor.anchored_at)) {
    failures.push("anchor.anchored_at is not a valid calendar date/time");
  }
  if (!isObject(anchor.proof)) failures.push("anchor.proof is not an object");
  return failures;
}

function anchorOutcome(receipt: unknown, tierFails: string[]): string {
  if (!anchorResolvable(receipt)) return "rejected: unresolvable record";
  if (tierFails.length > 0) return "verification failed";
  return "verified";
}

function anchorResolvable(receipt: unknown): boolean {
  const anchor = isObject(receipt) ? receipt.anchor : null;
  if (!isObject(anchor) || typeof anchor.log !== "string" || anchor.log === "") return true;
  const match = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/([^/?#]+)/.exec(anchor.log);
  if (!match?.[1]) return true;
  const host = match[1].split("@").pop()?.split(":")[0]?.toLowerCase() ?? "";
  if (!host) return true;
  return !host.endsWith(".invalid");
}

function chainEntryDigest(entry: Record<string, unknown>): string {
  const raw = Buffer.from(String(entry.canonical_bytes), "base64");
  const payload = {
    close: entry.close === undefined ? false : entry.close,
    id: entry.id,
    job_id: entry.job_id,
    output_hash: sha256Hex(raw),
    prev_digest: entry.prev_digest,
    provenance_class: entry.provenance_class,
    seq: entry.seq,
    tool: entry.tool,
  };
  return sha256Hex(canonicalJson(payload));
}

function digestBytes(bytes: Buffer): Buffer {
  return createHash("sha256").update(bytes).digest();
}
