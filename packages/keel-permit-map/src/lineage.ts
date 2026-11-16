import { canonical, digest } from "@gatepass/kit";

/**
 * Local comparator name. draft-munoz-scitt-permit-profile-01 defines the term
 * Comparator Profile and does not register identifiers (Appendix B, issue 9).
 */
export const COMPARATOR_PROFILE = "gatepass.playbook-exact-arg.v1";

const HEX64 = /^[0-9a-f]{64}$/;
const OPAQUE_ID = /^[A-Za-z0-9_-]{4,80}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TOKEN = /^[a-z0-9_]{2,64}$/;

const AUTHORITY_KEYS = [
  "binding_request_hash",
  "destinations",
  "max_amount",
  "playbook_id",
  "playbook_version",
  "tools",
  "use",
] as const;

const LINEAGE_KEYS = [
  "authority_hash",
  "authority_representation",
  "comparator_profile",
  "parent_authority_hash",
  "parent_permit_id",
] as const;

export interface AuthorityRepresentation {
  playbook_id: string;
  playbook_version: string;
  tools: string[];
  max_amount: number | null;
  destinations: string[];
  use: "mandate" | "once";
  binding_request_hash: string | null;
}

export interface AuthorityLineage {
  comparator_profile: typeof COMPARATOR_PROFILE;
  parent_permit_id: string | null;
  parent_authority_hash: string | null;
  authority_representation: AuthorityRepresentation;
  authority_hash: string;
}

export interface AttenuationResult {
  attenuated: boolean;
  experimental: true;
  profile: "draft-munoz-scitt-permit-profile-01";
  comparator_profile: typeof COMPARATOR_PROFILE | null;
  signed_or_chain_committed: false;
  cose: false;
  scitt: false;
  errors: string[];
}

export function normalizeAuthority(input: AuthorityRepresentation): AuthorityRepresentation {
  if (!OPAQUE_ID.test(input.playbook_id) || !DAY.test(input.playbook_version)) throw new Error("authority_invalid");
  if (input.use !== "mandate" && input.use !== "once") throw new Error("authority_invalid");
  const tools = uniqueSorted(input.tools, TOKEN);
  if (tools.length === 0) throw new Error("authority_invalid");
  const destinations = uniqueSorted(input.destinations, TOKEN);
  const max_amount = readAmount(input.max_amount);
  const binding_request_hash = readBinding(input.binding_request_hash);
  if (input.binding_request_hash !== null && binding_request_hash === null) throw new Error("authority_invalid");
  if (input.use === "mandate" && binding_request_hash !== null) throw new Error("authority_invalid");
  if (input.use === "once" && binding_request_hash === null) throw new Error("authority_invalid");
  return {
    playbook_id: input.playbook_id,
    playbook_version: input.playbook_version,
    tools,
    max_amount,
    destinations,
    use: input.use,
    binding_request_hash,
  };
}

export function authorityHash(representation: AuthorityRepresentation): string {
  const text = canonical(representation);
  const hashed = digest(text);
  const match = /^sha256:([0-9a-f]{64})$/.exec(hashed);
  if (!match?.[1]) throw new Error("authority_hash");
  return match[1];
}

export function sealAuthority(
  representation: AuthorityRepresentation,
  parent: { id: string; authorityHash: string } | null,
): AuthorityLineage {
  const authority_representation = normalizeAuthority(representation);
  if (parent && (!OPAQUE_ID.test(parent.id) || !HEX64.test(parent.authorityHash))) throw new Error("parent_authority");
  return {
    comparator_profile: COMPARATOR_PROFILE,
    parent_permit_id: parent ? parent.id : null,
    parent_authority_hash: parent ? parent.authorityHash : null,
    authority_representation,
    authority_hash: authorityHash(authority_representation),
  };
}

export function amountFromArgs(args: Record<string, unknown> | undefined): number | null {
  if (!args || !Object.prototype.hasOwnProperty.call(args, "amount")) return null;
  return readAmount(args.amount);
}

export function destinationsFromArgs(args: Record<string, unknown> | undefined): string[] {
  if (!args || !Object.prototype.hasOwnProperty.call(args, "destination")) return [];
  if (typeof args.destination !== "string" || !TOKEN.test(args.destination)) throw new Error("destination_unmapped");
  return [args.destination];
}

export function attenuate(child: unknown, parent: unknown): AttenuationResult {
  const errors: string[] = [];
  const childPermit = readLinkedPermit(child);
  const parentPermit = readLinkedPermit(parent);
  if (!childPermit) errors.push("evidence_insufficient");
  if (!parentPermit) errors.push("parent_missing");
  if (!childPermit || !parentPermit) return verdict(errors, null);

  if (authorityHash(childPermit.representation) !== childPermit.authorityHash) errors.push("authority_hash");
  if (authorityHash(parentPermit.representation) !== parentPermit.authorityHash) errors.push("authority_hash");
  if (childPermit.comparator !== COMPARATOR_PROFILE || parentPermit.comparator !== COMPARATOR_PROFILE) {
    errors.push("comparator_mismatch");
  }
  if (childPermit.parentPermitId !== parentPermit.id || childPermit.parentAuthorityHash !== parentPermit.authorityHash) {
    errors.push("parent_binding");
  }
  if (childPermit.binding !== childPermit.representation.binding_request_hash) errors.push("binding_mismatch");
  if (parentPermit.binding !== parentPermit.representation.binding_request_hash) errors.push("binding_mismatch");
  if (parentPermit.revokeStatus === "revoked" || parentPermit.reason === "gatepass-revoked") errors.push("parent_revoked");
  else if (parentPermit.decision !== "allow") errors.push("parent_unusable");
  if (childPermit.decision !== "allow") errors.push("child_not_allow");
  errors.push(...compareAuthority(childPermit.representation, parentPermit.representation));
  const comparator = childPermit.comparator === COMPARATOR_PROFILE ? COMPARATOR_PROFILE : null;
  return verdict(errors, comparator);
}

function compareAuthority(child: AuthorityRepresentation, parent: AuthorityRepresentation): string[] {
  const errors: string[] = [];
  if (child.playbook_id !== parent.playbook_id || child.playbook_version !== parent.playbook_version) {
    errors.push("playbook_mismatch");
  }
  if (!subset(child.tools, parent.tools)) errors.push("tool_wider");
  if (child.max_amount !== null && (parent.max_amount === null || child.max_amount > parent.max_amount)) {
    errors.push("amount_wider");
  }
  if (!subset(child.destinations, parent.destinations)) errors.push("destination_wider");
  if (child.use === "mandate" && parent.use === "once") errors.push("use_wider");
  if (parent.binding_request_hash !== null && child.binding_request_hash !== parent.binding_request_hash) {
    errors.push("binding_wider");
  }
  return errors;
}

interface LinkedPermit {
  id: string;
  decision: "allow" | "deny" | "challenge";
  reason: string;
  revokeStatus: "active" | "revoked";
  binding: string | null;
  comparator: string;
  parentPermitId: string | null;
  parentAuthorityHash: string | null;
  representation: AuthorityRepresentation;
  authorityHash: string;
}

export function readLinkedPermit(value: unknown): LinkedPermit | null {
  if (!isPlain(value)) return null;
  const decision = value.decision;
  if (decision !== "allow" && decision !== "deny" && decision !== "challenge") return null;
  if (typeof value.id !== "string" || !OPAQUE_ID.test(value.id)) return null;
  const reason = typeof value.reason === "string" ? value.reason : "";
  const binding = readBinding(value.binding_request_hash);
  if (value.binding_request_hash !== null && binding === null) return null;
  const details = value.decision_details;
  if (!isPlain(details)) return null;
  const revokeStatus = details.revoke_status;
  if (revokeStatus !== "active" && revokeStatus !== "revoked") return null;
  const lineage = readLineage(details.gatepass_authority_lineage);
  if (!lineage) return null;
  return {
    id: value.id,
    decision,
    reason,
    revokeStatus,
    binding,
    comparator: lineage.comparator_profile,
    parentPermitId: lineage.parent_permit_id,
    parentAuthorityHash: lineage.parent_authority_hash,
    representation: lineage.authority_representation,
    authorityHash: lineage.authority_hash,
  };
}

function readLineage(value: unknown): AuthorityLineage | null {
  if (!isPlain(value) || !sameKeys(value, LINEAGE_KEYS)) return null;
  if (typeof value.comparator_profile !== "string" || value.comparator_profile.length === 0 || value.comparator_profile.length > 80) {
    return null;
  }
  const parentId = value.parent_permit_id;
  const parentHash = value.parent_authority_hash;
  let parent_permit_id: string | null;
  let parent_authority_hash: string | null;
  if (parentId === null && parentHash === null) {
    parent_permit_id = null;
    parent_authority_hash = null;
  } else if (typeof parentId === "string" && OPAQUE_ID.test(parentId) && typeof parentHash === "string" && HEX64.test(parentHash)) {
    parent_permit_id = parentId;
    parent_authority_hash = parentHash;
  } else {
    return null;
  }
  if (typeof value.authority_hash !== "string" || !HEX64.test(value.authority_hash)) return null;
  const representation = readAuthority(value.authority_representation);
  if (!representation) return null;
  return {
    comparator_profile: value.comparator_profile as typeof COMPARATOR_PROFILE,
    parent_permit_id,
    parent_authority_hash,
    authority_representation: representation,
    authority_hash: value.authority_hash,
  };
}

function readAuthority(value: unknown): AuthorityRepresentation | null {
  if (!isPlain(value) || !sameKeys(value, AUTHORITY_KEYS)) return null;
  if (typeof value.playbook_id !== "string" || !OPAQUE_ID.test(value.playbook_id)) return null;
  if (typeof value.playbook_version !== "string" || !DAY.test(value.playbook_version)) return null;
  if (value.use !== "mandate" && value.use !== "once") return null;
  if (!Array.isArray(value.tools) || !normalizedTokens(value.tools)) return null;
  if (!Array.isArray(value.destinations) || !normalizedTokens(value.destinations, true)) return null;
  let max_amount: number | null;
  try {
    max_amount = readAmount(value.max_amount);
  } catch {
    return null;
  }
  const binding_request_hash = readBinding(value.binding_request_hash);
  if (value.binding_request_hash !== null && binding_request_hash === null) return null;
  if (value.use === "mandate" && binding_request_hash !== null) return null;
  if (value.use === "once" && binding_request_hash === null) return null;
  return {
    playbook_id: value.playbook_id,
    playbook_version: value.playbook_version,
    tools: value.tools as string[],
    max_amount,
    destinations: value.destinations as string[],
    use: value.use,
    binding_request_hash,
  };
}

function verdict(errors: string[], comparator: typeof COMPARATOR_PROFILE | null): AttenuationResult {
  return {
    attenuated: errors.length === 0,
    experimental: true,
    profile: "draft-munoz-scitt-permit-profile-01",
    comparator_profile: comparator,
    signed_or_chain_committed: false,
    cose: false,
    scitt: false,
    errors,
  };
}

function readAmount(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("amount_unmapped");
  return value;
}

function readBinding(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value === "string" && HEX64.test(value)) return value;
  return null;
}

function uniqueSorted(values: string[], pattern: RegExp): string[] {
  if (!Array.isArray(values)) throw new Error("authority_invalid");
  const out: string[] = [];
  for (const value of values) {
    if (typeof value !== "string" || !pattern.test(value)) throw new Error("authority_invalid");
    if (!out.includes(value)) out.push(value);
  }
  out.sort();
  return out;
}

function normalizedTokens(values: unknown[], allowEmpty = false): boolean {
  if (!Array.isArray(values)) return false;
  if (values.length === 0) return allowEmpty;
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i];
    if (typeof value !== "string" || !TOKEN.test(value)) return false;
    if (i > 0 && value <= (values[i - 1] as string)) return false;
  }
  return true;
}

function subset(child: string[], parent: string[]): boolean {
  return child.every((item) => parent.includes(item));
}

function sameKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const present = Object.keys(value).sort();
  const expected = [...keys].sort();
  return present.length === expected.length && present.every((key, index) => key === expected[index]);
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
