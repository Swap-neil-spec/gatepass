import { verify, type VerifyResult } from "gatepass-verify";

export type GateKind = "consent" | "decision";

export type GateStatus =
  | "pending"
  | "approved"
  | "denied"
  | "expired"
  | "revoked"
  | "tampered"
  | "widened"
  | "malformed";

export interface ArgLine {
  name: string;
  value: string;
}

export interface GateCard {
  id: string;
  kind: GateKind;
  kindLabel: string;
  title: string;
  whoLabel: string;
  who: string;
  args: ArgLine[];
  status: GateStatus;
  statusLabel: string;
  verdictLabel: string;
  checkedAt: string;
  note: string;
}

export interface TimelineSource {
  id: string;
  raw: unknown;
  now: string;
}

const STATUS_LABEL: Record<GateStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  denied: "Denied",
  expired: "Expired",
  revoked: "Revoked",
  tampered: "Tampered",
  widened: "Widened beyond mandate",
  malformed: "Malformed",
};

export function timelineFromReceipts(sources: readonly TimelineSource[]): GateCard[] {
  const cards: GateCard[] = [];
  for (const source of sources) {
    const result = verify(JSON.stringify(source.raw), { now: new Date(source.now) });
    cards.push(...cardsFor(source, result));
  }
  return cards;
}

function cardsFor(source: TimelineSource, result: VerifyResult): GateCard[] {
  const body = source.raw;
  if (!isRecord(body)) return [];
  if (body["profile"] === "haps-v0.4") return [hapsCard(source, body, result)];
  if (body["profile"] === "action-v1" || body["v"] === "action-1") return [actionCard(source, body, result)];
  if (Array.isArray(body["permits"])) return keelCards(source, body, result);
  return [];
}

function hapsCard(source: TimelineSource, body: Record<string, unknown>, result: VerifyResult): GateCard {
  const record = result.records[0];
  const claims = isRecord(body["claims"]) ? body["claims"] : {};
  const action = isRecord(body["action"]) ? body["action"] : {};
  const inner = isRecord(action["action"]) ? action["action"] : {};
  const parameters = isRecord(inner["parameters"]) ? inner["parameters"] : {};
  const status = statusFor(record?.verdict ?? "malformed", "allow");
  return {
    id: source.id,
    kind: "consent",
    kindLabel: "Consent gate",
    title: typeof inner["type"] === "string" ? inner["type"] : "Consent",
    whoLabel: "Who approved",
    who: typeof claims["subject"] === "string" ? claims["subject"] : "No subject in the record",
    args: flattenArgs(parameters),
    status,
    statusLabel: STATUS_LABEL[status],
    verdictLabel: record?.label ?? "Malformed",
    checkedAt: source.now,
    note: record?.summary ?? "",
  };
}

function actionCard(source: TimelineSource, body: Record<string, unknown>, result: VerifyResult): GateCard {
  const record = result.records[0];
  const receipt = isRecord(body["record"]) ? body["record"] : body;
  const outcome = typeof receipt["outcome"] === "string" ? receipt["outcome"] : "";
  const decision = outcome === "BLOCKED" ? "deny" : "allow";
  const status = statusFor(record?.verdict ?? "malformed", decision);
  const args = isRecord(body["args"])
    ? flattenArgs(body["args"])
    : [{ name: "args_hash", value: typeof receipt["args_hash"] === "string" ? receipt["args_hash"] : "-" }];
  return {
    id: source.id,
    kind: "decision",
    kindLabel: "Decision gate",
    title: typeof receipt["tool"] === "string" ? receipt["tool"] : "Action",
    whoLabel: "Who approved",
    who: "No approver in the record",
    args,
    status,
    statusLabel: STATUS_LABEL[status],
    verdictLabel: record?.label ?? "Malformed",
    checkedAt: source.now,
    note: outcome === "BLOCKED" ? "The receipt records a refusal. The caller-asserted agent is not an approver." : (record?.summary ?? ""),
  };
}

function keelCards(source: TimelineSource, body: Record<string, unknown>, result: VerifyResult): GateCard[] {
  const permits = body["permits"] as unknown[];
  const requests = isRecord(body["requests"]) ? body["requests"] : {};
  return permits.map((permit, index) => {
    const item = isRecord(permit) ? permit : {};
    const record = result.records[index];
    const decision = typeof item["decision"] === "string" ? item["decision"] : "";
    const status = statusFor(record?.verdict ?? "malformed", decision);
    const details = isRecord(item["decision_details"]) ? item["decision_details"] : {};
    const id = typeof item["id"] === "string" ? item["id"] : source.id;
    const request = isRecord(requests[id]) ? requests[id] : {};
    const args = isRecord(request["arguments"]) ? flattenArgs(request["arguments"]) : scopeArgs(item);
    return {
      id: `${source.id}:${id}`,
      kind: "decision" as const,
      kindLabel: "Decision gate",
      title: typeof item["action_name"] === "string" ? item["action_name"] : "Permit",
      whoLabel: "Who approved",
      who: typeof details["approver"] === "string" ? details["approver"] : "No approver in the record",
      args,
      status,
      statusLabel: STATUS_LABEL[status],
      verdictLabel: record?.label ?? "Malformed",
      checkedAt: source.now,
      note: record?.summary ?? "",
    };
  });
}

function statusFor(verdict: string, decision: string): GateStatus {
  if (verdict === "tampered") return "tampered";
  if (verdict === "widened") return "widened";
  if (verdict === "revoked") return "revoked";
  if (verdict === "expired") return "expired";
  if (verdict === "malformed") return "malformed";
  if (decision === "challenge") return "pending";
  if (decision === "deny") return "denied";
  return "approved";
}

function scopeArgs(permit: Record<string, unknown>): ArgLine[] {
  const envelope = isRecord(permit["authority_envelope"]) ? permit["authority_envelope"] : {};
  const tools = Array.isArray(envelope["tools"]) ? envelope["tools"].join(", ") : "-";
  return [{ name: "tools", value: tools }];
}

function flattenArgs(value: Record<string, unknown>, prefix = ""): ArgLine[] {
  const lines: ArgLine[] = [];
  for (const [key, item] of Object.entries(value)) {
    const name = prefix ? `${prefix}.${key}` : key;
    if (isRecord(item)) lines.push(...flattenArgs(item, name));
    else if (Array.isArray(item)) lines.push({ name, value: item.map((part) => String(part)).join(", ") });
    else lines.push({ name, value: item === null || item === undefined ? "-" : String(item) });
  }
  return lines;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
