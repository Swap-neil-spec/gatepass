import { LABEL, LOWER_ID, OPAQUE_ID, isPlainObject } from "./shape.js";
import type { Playbook } from "./playbook.js";

export interface Namespace {
  id: string;
  label: string;
}

export interface GovernanceProfile {
  id: string;
  namespaceId: string;
  playbookId: string;
  approverIds: string[];
  retention: "json_csv";
  risks: {
    low: "standing" | "session";
    high: "once" | "session";
  };
  notes: string;
}

export function parseNamespace(input: unknown, fallbackLabel = "Sample BD desk"): Namespace {
  if (typeof input === "string") {
    if (!LOWER_ID.test(input)) throw new Error("namespace_invalid");
    return { id: input, label: fallbackLabel };
  }
  if (!isPlainObject(input)) throw new Error("namespace_invalid");
  if (typeof input.id !== "string" || !LOWER_ID.test(input.id)) throw new Error("namespace_invalid");
  if (typeof input.label !== "string" || !LABEL.test(input.label)) throw new Error("namespace_invalid");
  return { id: input.id, label: input.label };
}

export function standingProfile(namespace: Namespace, playbook: Playbook): GovernanceProfile {
  return {
    id: `gp_${namespace.id}`,
    namespaceId: namespace.id,
    playbookId: playbook.id,
    approverIds: [...playbook.approverIds],
    retention: "json_csv",
    risks: { low: "standing", high: "once" },
    notes: "Standing approvers and retention for this desk. Not legal advice.",
  };
}

export function loadProfile(input: unknown, namespace: Namespace, playbook: Playbook): GovernanceProfile {
  if (!isPlainObject(input)) throw new Error("profile_invalid");
  if (typeof input.id !== "string" || !OPAQUE_ID.test(input.id)) throw new Error("profile_invalid");
  if (input.namespaceId !== namespace.id || input.playbookId !== playbook.id) throw new Error("profile_mismatch");
  if (input.retention !== "json_csv") throw new Error("profile_invalid");
  if (typeof input.notes !== "string" || input.notes.length < 10) throw new Error("profile_invalid");
  if (!Array.isArray(input.approverIds) || input.approverIds.length === 0) throw new Error("profile_invalid");
  const approverIds = input.approverIds.map((id) => {
    if (typeof id !== "string" || !LOWER_ID.test(id)) throw new Error("profile_invalid");
    return id;
  });
  for (const required of playbook.approverIds) {
    if (!approverIds.includes(required)) throw new Error("profile_invalid");
  }
  if (!isPlainObject(input.risks)) throw new Error("profile_invalid");
  const low = input.risks.low;
  const high = input.risks.high;
  if (low !== "standing" && low !== "session") throw new Error("profile_invalid");
  if (high !== "once" && high !== "session") throw new Error("profile_invalid");
  return {
    id: input.id,
    namespaceId: namespace.id,
    playbookId: playbook.id,
    approverIds,
    retention: "json_csv",
    risks: { low, high },
    notes: input.notes,
  };
}
