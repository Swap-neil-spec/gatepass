import { Json, JsonNum, asString, isObject } from "./jcs.js";

const HEX64 = /^[0-9a-f]{64}$/;
const INT_RE = /^(0|[1-9][0-9]*)$/;
const SCHEMA = /^0\.1\.[0-9]+$/;
const TS = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.(\d{1,6}))?Z$/;

export class FieldError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FieldError";
  }
}

interface Rule {
  path: string;
  typ: string;
  req: string;
  nullOk: boolean;
}

const NOTES: Record<string, string> = {
  "(2)": "decision.verdict is ALLOW, DENY, REFUSE, ESCALATE, DEFER or OBSERVE",
  "(3)": "actionOutcome.status is notAttempted, blocked, refused, attempted, executed, failed or unknown",
  "(4)": "status is executed, refused, failed or partial",
  "(5)": "relationships[].relation is supersedes, revises, corrects, retracts, renews, derivedFrom or amends",
  "(6)": "relationships[].reasonCode is correction, rerun, data-update, methodology-update, policy-change, withdrawal or other",
};

function rules(rows: string[]): Rule[] {
  return rows.map((row) => {
    const [path, typ, req, nullOk] = row.split("|");
    return { path: path ?? "", typ: typ ?? "", req: req ?? "", nullOk: nullOk === "yes" };
  });
}

const DECISION = rules([
  "schemaVersion|\"0.1.\" and one or more digits|yes|no",
  "decisionId|non-empty string|yes|no",
  "decisionType|preActionAuthorization|yes|no",
  "decidedAt|timestamp|yes|no",
  "recordedAt|timestamp|no|no",
  "decisionMaker|object|yes|no",
  "decisionMaker.id|non-empty string|yes|no",
  "decisionMaker.version|any value|no|yes",
  "agent|object|yes|no",
  "agent.id|non-empty string|yes|no",
  "agent.version|string|no|no",
  "agent.configurationDigest|digest|no|no",
  "principal|object|yes|no",
  "principal.id|non-empty string|yes|no",
  "principal.authnContextRef|object|no|no",
  "principal.authnContextRef.uri|string|no|no",
  "principal.authnContextRef.digest|digest|no|no",
  "delegationRefs|array of any values|no|no",
  "proposedAction|object|yes|no",
  "proposedAction.actionType|string|yes|no",
  "proposedAction.target|object|no|no",
  "proposedAction.target.name|string|no|no",
  "proposedAction.target.uri|string|no|no",
  "proposedAction.target.digest|digest|no|no",
  "proposedAction.method|string|no|no",
  "proposedAction.parametersDigest|digest|(1)|no",
  "proposedAction.parametersRef|open object|(1)|no",
  "proposedAction.parametersSchemaRef|object|no|no",
  "proposedAction.parametersSchemaRef.uri|string|no|no",
  "proposedAction.parametersSchemaRef.digest|digest|no|no",
  "inputSnapshot|array of objects|yes|no",
  "inputSnapshot[].name|string|no|no",
  "inputSnapshot[].uri|string|no|no",
  "inputSnapshot[].digest|digest|yes|no",
  "inputSnapshot[].mediaType|string|no|no",
  "policyBoundary|object|yes|no",
  "policyBoundary.policyEngine|non-empty string|yes|no",
  "policyBoundary.policyId|non-empty string|yes|no",
  "policyBoundary.decisionPath|non-empty string|yes|no",
  "policyBoundary.policyDigest|digest|yes|no",
  "policyBoundary.bundleRevision|string|no|no",
  "policyBoundary.validFrom|timestamp|no|no",
  "policyBoundary.validUntil|timestamp|no|no",
  "evidenceRefs|array of objects|yes|no",
  "evidenceRefs[].relation|string|yes|no",
  "evidenceRefs[].digest|digest|yes|no",
  "evidenceRefs[].artifactDigest|digest|no|no",
  "evidenceRefs[].uri|string|no|no",
  "evidenceRefs[].predicateType|string|no|no",
  "evidenceRefs[].typedDigest|typedDigest|no|no",
  "decision|object|yes|no",
  "decision.verdict|(2)|yes|no",
  "decision.reasonCodes|non-empty array of non-empty strings|yes|no",
  "decision.humanReadableSummary|string|no|no",
  "decision.obligations|array of any values|no|no",
  "decision.allowedScope|array of any values|no|no",
  "notChecked|array of objects or strings|yes|no",
  "notChecked[].field|string|no|no",
  "notChecked[].reason|string|no|no",
  "notChecked[].impact|string|no|no",
  "decisionChangeConditions|array of objects|yes|no",
  "decisionChangeConditions[].conditionType|string|no|no",
  "decisionChangeConditions[].description|string|no|no",
  "decisionChangeConditions[].requiredEvidenceType|string|no|no",
  "actionOutcome|object|no|no",
  "actionOutcome.status|(3)|no|no",
  "actionOutcome.performedAt|timestamp|no|yes",
  "actionOutcome.outcomeRef|object|no|yes",
  "actionOutcome.outcomeRef.uri|string|no|no",
  "actionOutcome.outcomeRef.digest|digest|no|no",
  "traceContext|open object|no|no",
  "privacy|object|yes|no",
  "privacy.rawInputsIncluded|boolean|yes|no",
  "privacy.redactionProfile|string|no|no",
  "privacy.erased|array of any values|no|no",
  "privacy.masked|array of any values|no|no",
  "validity|object|yes|no",
  "validity.audience|non-empty array of non-empty strings|yes|no",
  "validity.nonce|non-empty string|yes|no",
  "validity.expiresAt|timestamp|yes|no",
  "sequence|object|no|no",
  "sequence.runId|non-empty string|yes|no",
  "sequence.seq|integer, 0 or more|yes|no",
  "relationships|array of 1 to 64 objects|no|no",
  "relationships[].relation|(5)|yes|no",
  "relationships[].targetReceiptDigest|relationDigest|yes|no",
  "relationships[].targetSubjectDigest|relationDigest|no|no",
  "relationships[].reason|string|no|no",
  "relationships[].reasonCode|(6)|no|no",
  "relationships[].declaredAt|timestamp|no|no",
]);

const OUTCOME = rules([
  "schemaVersion|\"0.1.\" and one or more digits|yes|no",
  "outcomeId|non-empty string|yes|no",
  "decisionRef|digest|yes|no",
  "executor|object|yes|no",
  "executor.id|non-empty string|yes|no",
  "executor.keyId|string|no|no",
  "requestedActionDigest|digest|yes|no",
  "status|(4)|yes|no",
  "performedAt|timestamp|yes|no",
  "effectDigest|digest|no|no",
  "actualActionDigest|digest|no|no",
  "responseDigest|digest|no|no",
  "policyPurpose|outcome|no|no",
  "receiverRefs|array of objects|no|no",
  "receiverRefs[].relation|non-empty string|yes|no",
  "receiverRefs[].digest|digest|yes|no",
  "receiverRefs[].receiverId|string|no|no",
  "receiverRefs[].receiverKeyId|string|no|no",
  "receiverRefs[].artifactDigest|digest|no|no",
  "sequence|object|no|no",
  "sequence.runId|non-empty string|yes|no",
  "sequence.seq|integer, 0 or more|yes|no",
  "recordedAt|timestamp|no|no",
  "limitations|array of strings|no|no",
  "traceContext|object|no|no",
  "traceContext.traceparent|string|no|no",
  "validity|object|no|no",
  "validity.audience|array of any values|no|no",
  "validity.nonce|string|no|no",
  "relationships|array of 1 to 64 objects|no|no",
  "relationships[].relation|(5)|yes|no",
  "relationships[].targetReceiptDigest|relationDigest|yes|no",
  "relationships[].targetSubjectDigest|relationDigest|no|no",
  "relationships[].reason|string|no|no",
  "relationships[].reasonCode|(6)|no|no",
  "relationships[].declaredAt|timestamp|no|no",
]);

function parentOf(path: string): string {
  const i = path.lastIndexOf(".");
  return i >= 0 ? path.slice(0, i) : "";
}

function last(path: string): string {
  const i = path.lastIndexOf(".");
  return i >= 0 ? path.slice(i + 1) : path;
}

class Table {
  children = new Map<string, Rule[]>();
  constructor(list: Rule[]) {
    for (const rule of list) {
      const parent = parentOf(rule.path);
      const rows = this.children.get(parent) ?? [];
      rows.push(rule);
      this.children.set(parent, rows);
    }
  }

  check(value: Json, kind: "decision" | "outcome"): void {
    if (!isObject(value)) throw new FieldError("predicate is not an object");
    this.obj(value, "", "predicate");
    if (kind === "decision") notAssessable(value);
  }

  obj(m: { [key: string]: Json }, key: string, where: string): void {
    const listed = new Map<string, Rule>();
    for (const rule of this.children.get(key) ?? []) listed.set(last(rule.path), rule);
    for (const name of Object.keys(m)) {
      if (!listed.has(name)) throw new FieldError(`${where}.${name} is not a member the table of Section 3.8 lists`);
    }
    for (const [name, rule] of listed) {
      if (!Object.hasOwn(m, name) && rule.req === "yes") throw new FieldError(`${where}.${name} is required by the table of Section 3.8`);
    }
    if (key === "proposedAction" && !Object.hasOwn(m, "parametersDigest") && !Object.hasOwn(m, "parametersRef")) {
      throw new FieldError(`${where} has neither parametersDigest nor parametersRef (note (1))`);
    }
    for (const name of Object.keys(m)) this.val(m[name] as Json, listed.get(name) as Rule, `${where}.${name}`);
  }

  val(x: Json, rule: Rule, where: string): void {
    if (x === null) {
      if (rule.nullOk) return;
      throw new FieldError(`${where} is null`);
    }
    const typ = rule.typ;
    if (typ === "any value") return noNull(x, where);
    if (typ === "object") {
      if (!isObject(x)) throw new FieldError(`${where} is not an object`);
      return this.obj(x, rule.path, where);
    }
    if (typ === "open object") {
      if (!isObject(x)) throw new FieldError(`${where} is not an object`);
      return noNull(x, where);
    }
    if (typ.startsWith("array") || typ.startsWith("non-empty array")) return this.array(x, rule, where);
    if (typ === "string") {
      if (typeof x !== "string") throw new FieldError(`${where} is not a string`);
      return;
    }
    if (typ === "non-empty string") {
      if (!nonEmpty(x)) throw new FieldError(`${where} is not a non-empty string`);
      return;
    }
    if (typ === "boolean") {
      if (typeof x !== "boolean") throw new FieldError(`${where} is not a boolean`);
      return;
    }
    if (typ === "integer, 0 or more") {
      if (!(x instanceof JsonNum) || !INT_RE.test(x.lit) || BigInt(x.lit) < 0n) {
        throw new FieldError(`${where} is not an integer of 0 or more`);
      }
      return;
    }
    if (typ === "digest") {
      if (!digestOf(x)) throw new FieldError(`${where} is not a digest`);
      return;
    }
    if (typ === "timestamp") {
      if (typeof x !== "string" || parseTime(x) === null) throw new FieldError(`${where} is not a timestamp`);
      return;
    }
    if (typ === "typedDigest") return typedDigest(x, where);
    if (typ === '"0.1." and one or more digits') {
      if (typeof x !== "string" || !SCHEMA.test(x)) throw new FieldError(`${where} is not "0.1." and one or more digits`);
      return;
    }
    if (typ === "relationDigest") return relationDigest(x, where);
    if (typ.startsWith("(") && NOTES[typ]) {
      const allowed = enumOf(NOTES[typ] ?? "");
      if (typeof x !== "string" || !allowed.includes(x)) throw new FieldError(`${where} is not one of the values of note ${typ}`);
      return;
    }
    if (/^[A-Za-z]+$/.test(typ)) {
      if (x !== typ) throw new FieldError(`${where} is not ${typ}`);
      return;
    }
    throw new FieldError(`unknown type ${typ}`);
  }

  array(x: Json, rule: Rule, where: string): void {
    if (!Array.isArray(x)) throw new FieldError(`${where} is not an array`);
    if (rule.typ.startsWith("non-empty") && x.length === 0) throw new FieldError(`${where} is empty`);
    if (rule.typ === "array of 1 to 64 objects" && (x.length < 1 || x.length > 64)) {
      throw new FieldError(`${where} holds ${x.length} entries, not 1 to 64`);
    }
    x.forEach((entry, i) => {
      const w = `${where}[${i}]`;
      if (rule.typ === "array of objects" || rule.typ === "array of 1 to 64 objects") {
        if (!isObject(entry)) throw new FieldError(`${w} is not an object`);
        this.obj(entry, `${rule.path}[]`, w);
        return;
      }
      if (rule.typ === "array of objects or strings") {
        if (typeof entry === "string") return;
        if (!isObject(entry)) throw new FieldError(`${w} is neither an object nor a string`);
        this.obj(entry, `${rule.path}[]`, w);
        return;
      }
      if (rule.typ === "array of strings") {
        if (typeof entry !== "string") throw new FieldError(`${w} is not a string`);
        return;
      }
      if (rule.typ === "non-empty array of non-empty strings") {
        if (!nonEmpty(entry)) throw new FieldError(`${w} is not a non-empty string`);
        return;
      }
      if (rule.typ === "array of any values") {
        noNull(entry, w);
        return;
      }
      throw new FieldError(`unknown type ${rule.typ}`);
    });
  }
}

function noNull(value: Json, where: string): void {
  if (value === null) throw new FieldError(`${where} is null where no rule permits it`);
  if (Array.isArray(value)) value.forEach((entry, i) => noNull(entry, `${where}[${i}]`));
  else if (isObject(value)) {
    for (const key of Object.keys(value)) noNull(value[key] as Json, `${where}.${key}`);
  }
}

function nonEmpty(value: Json | undefined): boolean {
  return typeof value === "string" && value.length > 0;
}

function typedDigest(value: Json, where: string): void {
  if (!isObject(value)) throw new FieldError(`${where} is not an object`);
  for (const key of Object.keys(value)) {
    if (key !== "type" && key !== "purpose" && key !== "digestAlgorithm" && key !== "digest") {
      throw new FieldError(`${where} has the member ${key}`);
    }
  }
  if (!nonEmpty(value.type)) throw new FieldError(`${where}.type is not a non-empty string`);
  if (Object.hasOwn(value, "purpose") && !nonEmpty(value.purpose)) throw new FieldError(`${where}.purpose is not a non-empty string`);
  if (value.digestAlgorithm !== "jcs-sha256-v1") throw new FieldError(`${where}.digestAlgorithm is not jcs-sha256-v1`);
  if (typeof value.digest !== "string" || !HEX64.test(value.digest)) {
    throw new FieldError(`${where}.digest is not 64 lowercase hexadecimal digits`);
  }
}

function relationDigest(value: Json, where: string): void {
  if (!isObject(value) || Object.keys(value).length !== 2) throw new FieldError(`${where} is not a relationDigest`);
  if (value.digestAlgorithm !== "jcs-sha256-v1") throw new FieldError(`${where}.digestAlgorithm is not jcs-sha256-v1`);
  if (typeof value.digest !== "string" || !HEX64.test(value.digest)) {
    throw new FieldError(`${where}.digest is not 64 lowercase hexadecimal digits`);
  }
}

function enumOf(note: string): string[] {
  const tail = note.slice(note.indexOf(" is ") + 4).replaceAll(" or ", ", ");
  return tail.split(",").map((part) => part.trim());
}

function notAssessable(predicate: { [key: string]: Json }): void {
  const decision = predicate.decision;
  if (!isObject(decision) || !Array.isArray(decision.reasonCodes)) return;
  if (!decision.reasonCodes.some((code) => code === "not_assessable")) return;
  if (decision.verdict !== "REFUSE") throw new FieldError("not_assessable requires verdict REFUSE");
  const notes = predicate.notChecked;
  const conditions = predicate.decisionChangeConditions;
  const noted = Array.isArray(notes) && notes.some((entry) => isObject(entry) && nonEmpty(entry.field) && nonEmpty(entry.reason));
  const described = Array.isArray(conditions) && conditions.some((entry) => isObject(entry) && nonEmpty(entry.description));
  if (!noted || !described) throw new FieldError("not_assessable requires notChecked and decisionChangeConditions entries");
}

export function digestOf(value: Json | undefined): string | undefined {
  if (!isObject(value) || Object.keys(value).length !== 1) return undefined;
  const hex = asString(value.sha256);
  return hex && HEX64.test(hex) ? hex : undefined;
}

export function parseTime(value: string): bigint | null {
  const match = TS.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return null;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < 1 || day > (days[month] ?? 0)) return null;
  const frac = (match[8] ?? "").padEnd(9, "0");
  return BigInt(`${match[1]}${match[2]}${match[3]}${match[4]}${match[5]}${match[6]}${frac}`);
}

export function getPath(value: Json, path: string[]): Json | undefined {
  let cur: Json | undefined = value;
  for (const key of path) {
    if (!isObject(cur)) return undefined;
    cur = cur[key];
  }
  return cur;
}

const decisionTable = new Table(DECISION);
const outcomeTable = new Table(OUTCOME);

export function checkPredicate(value: Json, kind: "decision" | "outcome"): void {
  (kind === "decision" ? decisionTable : outcomeTable).check(value, kind);
}
