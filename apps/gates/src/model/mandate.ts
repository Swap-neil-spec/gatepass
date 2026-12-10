import { verify, type RecordResult } from "gatepass-verify";

export type MandateRelation = "root" | "equal" | "narrower" | "widened";

export interface ScopeItem {
  group: string;
  value: string;
  added: boolean;
}

export interface MandateNode {
  id: string;
  title: string;
  items: ScopeItem[];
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
    const parentPermit = parent ? permits.find((item) => item["id"] === parent) : undefined;
    nodes.set(id, nodeFor(permit, id, record, parentPermit));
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

function nodeFor(
  permit: Record<string, unknown>,
  id: string,
  record: RecordResult | undefined,
  parent: Record<string, unknown> | undefined,
): MandateNode {
  const envelope = isRecord(permit["authority_envelope"]) ? permit["authority_envelope"] : {};
  const parentEnvelope = parent && isRecord(parent["authority_envelope"]) ? parent["authority_envelope"] : {};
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
    items: scopeItems(envelope, parentEnvelope, parent !== undefined),
    relation,
    relationLabel,
    revoked,
    cascade,
    expired,
    statusLabel,
    children: [],
  };
}

const SCOPE_GROUPS = ["actions", "tools", "providers", "models", "data_classes", "regions"] as const;

function scopeItems(
  envelope: Record<string, unknown>,
  parentEnvelope: Record<string, unknown>,
  hasParent: boolean,
): ScopeItem[] {
  const items: ScopeItem[] = [];
  for (const group of SCOPE_GROUPS) {
    const values = stringList(envelope[group]);
    const parentValues = new Set(stringList(parentEnvelope[group]));
    for (const value of values) {
      items.push({
        group,
        value,
        added: hasParent && !parentValues.has(value),
      });
    }
  }
  return items;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
