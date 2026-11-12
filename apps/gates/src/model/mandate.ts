import { verify, type RecordResult } from "gatepass-verify";

export type MandateRelation = "root" | "equal" | "narrower" | "widened";

export interface MandateNode {
  id: string;
  title: string;
  scope: string[];
  relation: MandateRelation;
  relationLabel: string;
  revoked: boolean;
  cascade: boolean;
  expired: boolean;
  statusLabel: string;
  children: MandateNode[];
}

export function mandateFromBundle(raw: unknown, now: string): MandateNode[] {
  if (!isRecord(raw) || !Array.isArray(raw["permits"])) return [];
  const result = verify(JSON.stringify(raw), { now: new Date(now) });
  const permits = raw["permits"].filter(isRecord);
  const nodes = new Map<string, MandateNode>();
  const parentOf = new Map<string, string | null>();

  permits.forEach((permit, index) => {
    const id = typeof permit["id"] === "string" ? permit["id"] : `permit-${index}`;
    const record = result.records[index];
    const parent = typeof permit["parent_permit_id"] === "string" ? permit["parent_permit_id"] : null;
    parentOf.set(id, parent);
    nodes.set(id, nodeFor(permit, id, record));
  });

  const roots: MandateNode[] = [];
  for (const [id, node] of nodes) {
    const parent = parentOf.get(id);
    const parentNode = parent ? nodes.get(parent) : undefined;
    if (parentNode) parentNode.children.push(node);
    else roots.push(node);
  }
  return roots;
}

function nodeFor(permit: Record<string, unknown>, id: string, record: RecordResult | undefined): MandateNode {
  const envelope = isRecord(permit["authority_envelope"]) ? permit["authority_envelope"] : {};
  const tools = Array.isArray(envelope["tools"]) ? envelope["tools"].map(String) : [];
  const regions = Array.isArray(envelope["regions"]) ? envelope["regions"].map(String) : [];
  const verdict = record?.verdict ?? "malformed";
  const attenuation = record?.checks.find((check) => check.name === "attenuation")?.detail ?? "";
  const revocation = record?.checks.find((check) => check.name === "revocation")?.detail ?? "";
  let relation: MandateRelation = "root";
  if (verdict === "widened" || attenuation.includes("wider")) relation = "widened";
  else if (attenuation.includes("narrower")) relation = "narrower";
  else if (attenuation.includes("equal to the parent")) relation = "equal";
  const revoked = verdict === "revoked";
  const expired = verdict === "expired";
  const cascade = revoked && revocation.includes("parent");
  const relationLabel =
    relation === "widened"
      ? "Widened beyond mandate"
      : relation === "narrower"
        ? "Narrower than parent"
        : relation === "equal"
          ? "Equal to parent"
          : "Parent mandate";
  const statusLabel = revoked
    ? cascade
      ? "Revoked with parent"
      : "Revoked"
    : expired
      ? "Expired"
      : relationLabel;
  return {
    id,
    title: typeof permit["action_name"] === "string" ? permit["action_name"] : "Permit",
    scope: [`tools ${tools.join(", ") || "-"}`, `regions ${regions.join(", ") || "-"}`],
    relation,
    relationLabel,
    revoked,
    cascade,
    expired,
    statusLabel,
    children: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
