import { emptyHamr, hamrChainErrors, readHamr, type HamrLink, type HamrRequest, type HamrState } from "./hamr.js";
import {
  attenuate,
  authorityHash,
  COMPARATOR_PROFILE,
  readLinkedPermit,
  type AuthorityRepresentation,
} from "./lineage.js";

/**
 * Local profiles. They are not registered comparator identifiers and they are
 * not a claim that a GatePass permit is a mandate or a delegation receipt.
 *
 * Projection lives under decision_details.gatepass_local_draft_view and in the
 * field mapping below. Draft wire fields that GatePass does not have are not
 * invented on the permit. See the package README, "Attenuation across drafts".
 */
export const HULEA_PROFILE = "gatepass.local.hulea-wimse-agent-mandate-01";
export const NELSON_PROFILE = "gatepass.local.nelson-agent-delegation-receipts-11";
export const HAMR_PROFILE = "gatepass.local.hamr-oauth-agent-delegation-04";

/** draft-nelson-agent-delegation-receipts-11 Section 8.6 default. Depth >= this fails. */
export const NELSON_MAX_CHAIN_DEPTH = 3;

const HULEA_DRAFT_PREDS = ["eq", "in", "max", "min", "window", "sum_max", "cosign_above"] as const;
const DECIMAL = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
const NONNEG = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const PTR = /^\/[A-Za-z0-9_]+(?:\/[A-Za-z0-9_]+)*$/;
const BUDGET = /^[A-Za-z0-9_-]{1,80}$/;
const ACTION_TOKEN = /^[A-Za-z0-9_./:*+-]{1,200}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const LOCAL_VIEW_KEYS = [
  "constraints",
  "denied_actions",
  "expires_at",
  "floors",
  "max_chain_links",
  "max_depth",
  "scope",
  "time_window",
] as const;

export interface CompareOptions {
  /** Unix seconds. Hamr Section 13 step 9. The expiry instant itself has not passed. */
  now?: number;
  /** Overrides the leaf view. Hamr Section 7 maximum, counted as links. */
  maxChainLinks?: number;
  /** Verifier-held count. Not read from a link. Hamr Section 10.2 and Section 13 step 11. */
  hamrRequest?: HamrRequest;
}

export interface ProfileVerdict {
  profile: string;
  attenuated: boolean;
  experimental: true;
  signatures_checked: false;
  errors: string[];
}

interface Constraint {
  pred: string;
  ptr: string | null;
  value: unknown;
  period?: number;
  budget?: string;
  supported: boolean;
}

interface ActionRef {
  operation: string;
  resource: string;
}

interface TimeWindow {
  start: string;
  end: string;
}

interface LocalView {
  maxDepth: number;
  constraints: Constraint[];
  denied: ActionRef[];
  window: TimeWindow | null;
  hamr: HamrState;
}

interface Projected {
  actions: string[];
  locations: string[];
  playbookId: string;
  playbookVersion: string;
  maxDepth: number;
  constraints: Constraint[];
  denied: ActionRef[];
  window: TimeWindow | null;
  hamr: HamrState;
  hamrScope: string[];
}

interface Node {
  id: string;
  parentId: string | null;
  revoked: boolean;
  hashOk: boolean;
  projected: Projected | null;
  viewOk: boolean;
}

export function compareProfiles(
  child: unknown,
  parent: unknown,
  ancestors: unknown[] = [],
  options: CompareOptions = {},
): ProfileVerdict[] {
  const playbook = attenuate(child, parent);
  const loaded = loadNodes([child, parent, ...ancestors]);
  return [
    {
      profile: COMPARATOR_PROFILE,
      attenuated: playbook.attenuated,
      experimental: true,
      signatures_checked: false,
      errors: playbook.errors,
    },
    verdict(HULEA_PROFILE, huleaErrors(child, loaded)),
    verdict(NELSON_PROFILE, nelsonErrors(child, loaded)),
    verdict(HAMR_PROFILE, hamrErrors(child, loaded, options)),
  ];
}

function verdict(profile: string, errors: string[]): ProfileVerdict {
  return {
    profile,
    attenuated: errors.length === 0,
    experimental: true,
    signatures_checked: false,
    errors,
  };
}

function huleaErrors(child: unknown, loaded: Loaded): string[] {
  if (loaded.duplicate) return ["local.duplicate_id"];
  const leaf = leafNode(child, loaded);
  if (!leaf) return ["evidence_insufficient"];
  const walked = walk(leaf, loaded.byId);
  const errors: string[] = [];
  if (walked.chain.some((node) => !node.hashOk)) push(errors, "local.hash_mismatch");
  if (walked.chain.some((node) => !node.viewOk)) push(errors, "malformed");
  if (walked.broken) push(errors, "chain_broken");
  for (let i = 0; i < walked.chain.length - 1; i += 1) {
    const hopChild = walked.chain[i]?.projected;
    const hopParent = walked.chain[i + 1]?.projected;
    if (!hopChild || !hopParent) continue;
    compareHuleaHop(hopChild, hopParent, errors);
  }
  if (walked.chain.some((node) => node.revoked)) push(errors, "revoked");
  return errors;
}

function nelsonErrors(child: unknown, loaded: Loaded): string[] {
  if (loaded.duplicate) return ["local.duplicate_id"];
  const leaf = leafNode(child, loaded);
  if (!leaf) return ["evidence_insufficient"];
  const walked = walk(leaf, loaded.byId);
  const errors: string[] = [];
  if (walked.chain.some((node) => !node.hashOk)) push(errors, "local.hash_mismatch");
  if (walked.chain.some((node) => !node.viewOk)) push(errors, "local.malformed");
  if (walked.broken) push(errors, "ancestor_unresolved");
  for (let i = 0; i < walked.chain.length - 1; i += 1) {
    const hopChild = walked.chain[i]?.projected;
    const hopParent = walked.chain[i + 1]?.projected;
    if (!hopChild || !hopParent) continue;
    compareNelsonHop(hopChild, hopParent, errors);
  }
  if (walked.chain.length - 1 >= NELSON_MAX_CHAIN_DEPTH) push(errors, "CHAIN_DEPTH_EXCEEDED");
  if (walked.chain[0]?.revoked) push(errors, "receipt_revoked");
  if (walked.chain.slice(1).some((node) => node.revoked)) push(errors, "ANCESTOR_REVOKED");
  return errors;
}

function hamrErrors(child: unknown, loaded: Loaded, options: CompareOptions): string[] {
  if (loaded.duplicate) return ["local.duplicate_id"];
  const leaf = leafNode(child, loaded);
  if (!leaf) return ["evidence_insufficient"];
  const walked = walk(leaf, loaded.byId);
  const leafHamr = walked.chain[0]?.projected?.hamr;
  const configured = options.maxChainLinks ?? leafHamr?.maxChainLinks ?? null;
  const configInvalid = options.maxChainLinks === undefined && leafHamr?.maxChainLinksInvalid === true;
  if (!walked.broken && configured !== null && !configInvalid && walked.chain.length > configured) {
    return ["chain_depth_exceeded"];
  }
  const errors: string[] = [];
  if (walked.chain.some((node) => !node.hashOk)) push(errors, "local.hash_mismatch");
  if (walked.chain.some((node) => !node.viewOk)) push(errors, "malformed");
  if (configInvalid) push(errors, "depth_config_invalid");
  const links: Array<HamrLink | null> = walked.chain.map((node) => (node.projected ? toHamrLink(node.projected) : null));
  const chain = hamrChainErrors(links, {
    broken: walked.broken,
    ...(options.now !== undefined ? { now: options.now } : {}),
    ...(options.hamrRequest ? { request: options.hamrRequest } : {}),
  });
  for (const code of chain) push(errors, code);
  return errors;
}

function toHamrLink(projected: Projected): HamrLink {
  return {
    scope: projected.hamrScope,
    scopeInvalid: projected.hamr.scopeInvalid,
    expiresAt: projected.hamr.expiresAt,
    expiresState: projected.hamr.expiresState,
    floors: projected.hamr.floors,
    declaredAxes: projected.hamr.declaredAxes,
    unknownAxes: projected.hamr.unknownAxes,
    floorsInvalid: projected.hamr.floorsInvalid,
  };
}

function compareHuleaHop(child: Projected, parent: Projected, errors: string[]): void {
  if (parent.maxDepth < 1 || child.maxDepth > parent.maxDepth - 1) push(errors, "depth_exceeded");
  const details: string[] = [];
  if (!subset(child.actions, parent.actions)) details.push("local.actions_wider");
  if (!subset(child.locations, parent.locations)) details.push("local.locations_wider");
  if (child.playbookId !== parent.playbookId || child.playbookVersion !== parent.playbookVersion) {
    details.push("local.member_mismatch");
  }
  let unsupported = false;
  let missing = false;
  let wider = false;
  for (const constraint of parent.constraints) {
    if (!constraint.supported) {
      unsupported = true;
      continue;
    }
    const candidates = child.constraints.filter((item) => sameSlot(constraint, item));
    if (candidates.some((item) => covers(constraint, item))) continue;
    if (candidates.length === 0) missing = true;
    else wider = true;
  }
  if (unsupported) details.push("local.predicate_unsupported");
  if (missing) details.push("local.constraint_missing");
  if (wider) details.push("local.constraint_wider");
  if (details.length === 0) return;
  push(errors, "not_attenuated");
  for (const detail of details) push(errors, detail);
}

function compareNelsonHop(child: Projected, parent: Projected, errors: string[]): void {
  const childKeys = actionKeys(child);
  const parentKeys = new Set(actionKeys(parent));
  if (childKeys.some((key) => !parentKeys.has(key))) push(errors, "not_subset");
  if (childKeys.length >= parentKeys.size) push(errors, "not_strictly_narrower");
  const childDenied = new Set(child.denied.map(denialKey));
  if (parent.denied.some((item) => !childDenied.has(denialKey(item)))) push(errors, "denied_action_dropped");
  if (child.window && parent.window) {
    if (child.window.start < parent.window.start || child.window.end > parent.window.end) push(errors, "window_wider");
  } else if (child.window || parent.window) {
    push(errors, "window_unpaired");
  }
}

function covers(parent: Constraint, child: Constraint): boolean {
  if (parent.pred === "window" && child.pred === "window") {
    const left = parent.value as { nbf: number; exp: number };
    const right = child.value as { nbf: number; exp: number };
    return right.nbf >= left.nbf && right.exp <= left.exp;
  }
  if (child.ptr !== parent.ptr) return false;
  if (parent.pred === "eq") return child.pred === "eq" && identical(child.value, parent.value);
  if (parent.pred === "in") {
    const elements = parent.value as unknown[];
    if (child.pred === "eq") return elements.some((item) => identical(item, child.value));
    if (child.pred === "in") return (child.value as unknown[]).every((item) => elements.some((element) => identical(item, element)));
    return false;
  }
  if ((parent.pred === "max" || parent.pred === "cosign_above") && child.pred === parent.pred) {
    return cmpDecimal(String(child.value), String(parent.value)) <= 0;
  }
  if (parent.pred === "min" && child.pred === "min") return cmpDecimal(String(child.value), String(parent.value)) >= 0;
  if (parent.pred === "sum_max" && child.pred === "sum_max" && child.budget === parent.budget) {
    return cmpDecimal(String(child.value), String(parent.value)) <= 0 && (child.period ?? 0) >= (parent.period ?? 0);
  }
  return false;
}

function sameSlot(parent: Constraint, child: Constraint): boolean {
  if (parent.pred === "window") return child.pred === "window";
  return child.ptr === parent.ptr;
}

function actionKeys(node: Projected): string[] {
  return node.actions.map((tool) => `use::${node.playbookId}/${tool}`);
}

function denialKey(action: ActionRef): string {
  return `${action.operation}::${action.resource}`;
}

interface Loaded {
  byId: Map<string, Node>;
  duplicate: boolean;
}

function loadNodes(values: unknown[]): Loaded {
  const byId = new Map<string, Node>();
  let duplicate = false;
  for (const value of values) {
    const node = readNode(value);
    if (!node) continue;
    if (byId.has(node.id)) duplicate = true;
    byId.set(node.id, node);
  }
  return { byId, duplicate };
}

function leafNode(child: unknown, loaded: Loaded): Node | null {
  const link = readLinkedPermit(child);
  if (!link) return null;
  return loaded.byId.get(link.id) ?? null;
}

function walk(leaf: Node, byId: Map<string, Node>): { chain: Node[]; broken: boolean } {
  const chain: Node[] = [];
  const seen = new Set<string>();
  let current: Node | undefined = leaf;
  while (current) {
    if (seen.has(current.id)) return { chain, broken: true };
    seen.add(current.id);
    chain.push(current);
    if (!current.parentId) return { chain, broken: false };
    const next = byId.get(current.parentId);
    if (!next) return { chain, broken: true };
    current = next;
  }
  return { chain, broken: true };
}

function readNode(value: unknown): Node | null {
  const link = readLinkedPermit(value);
  if (!link) return null;
  const local = readLocalView(value);
  const projected = local.ok ? project(link.representation, local.view) : null;
  return {
    id: link.id,
    parentId: link.parentPermitId,
    revoked: link.revokeStatus === "revoked" || link.reason === "gatepass-revoked",
    hashOk: hashMatches(link.representation, link.authorityHash),
    projected,
    viewOk: local.ok,
  };
}

function hashMatches(representation: AuthorityRepresentation, claimedHash: string): boolean {
  try {
    return authorityHash(representation) === claimedHash;
  } catch {
    return false;
  }
}

function project(representation: AuthorityRepresentation, local: LocalView): Projected {
  const constraints = [...local.constraints];
  if (representation.max_amount !== null && !constraints.some((item) => item.pred === "max" && item.ptr === "/amount")) {
    constraints.push({
      pred: "max",
      ptr: "/amount",
      value: String(representation.max_amount),
      supported: true,
    });
  }
  return {
    actions: representation.tools,
    locations: representation.destinations,
    playbookId: representation.playbook_id,
    playbookVersion: representation.playbook_version,
    maxDepth: local.maxDepth,
    constraints,
    denied: local.denied,
    window: local.window,
    hamr: local.hamr,
    hamrScope: local.hamr.scopeInvalid ? [] : (local.hamr.scope ?? representation.tools),
  };
}

function readLocalView(value: unknown): { ok: true; view: LocalView } | { ok: false } {
  if (!isPlain(value) || !isPlain(value.decision_details)) return { ok: false };
  const bag = value.decision_details.gatepass_local_draft_view;
  if (bag === undefined) {
    return { ok: true, view: { maxDepth: 0, constraints: [], denied: [], window: null, hamr: emptyHamr() } };
  }
  if (!isPlain(bag)) return { ok: false };
  const keys = Object.keys(bag);
  if (keys.some((key) => !LOCAL_VIEW_KEYS.includes(key as (typeof LOCAL_VIEW_KEYS)[number]))) return { ok: false };
  const maxDepth = readDepth(bag.max_depth);
  if (maxDepth === null) return { ok: false };
  const constraints = readConstraints(bag.constraints);
  if (!constraints) return { ok: false };
  const denied = readDenied(bag.denied_actions);
  if (!denied) return { ok: false };
  const window = readTimeWindow(bag.time_window);
  if (window === undefined) return { ok: false };
  return { ok: true, view: { maxDepth, constraints, denied, window, hamr: readHamr(bag) } };
}

function readDepth(value: unknown): number | null {
  if (value === undefined) return 0;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) return null;
  return value;
}

function readConstraints(value: unknown): Constraint[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const constraints: Constraint[] = [];
  for (const item of value) {
    const constraint = readConstraint(item);
    if (!constraint) return null;
    constraints.push(constraint);
  }
  return constraints;
}

function readConstraint(value: unknown): Constraint | null {
  if (!isPlain(value) || typeof value.pred !== "string" || !Object.prototype.hasOwnProperty.call(value, "value")) return null;
  if (value.pred === "window") return readWindowConstraint(value);
  if (typeof value.ptr !== "string" || !PTR.test(value.ptr)) return null;
  if (!HULEA_DRAFT_PREDS.includes(value.pred as (typeof HULEA_DRAFT_PREDS)[number])) {
    if (!sameKeys(value, ["pred", "ptr", "value"])) return null;
    return { pred: value.pred, ptr: value.ptr, value: value.value, supported: false };
  }
  if (value.pred === "sum_max") return readSumMax(value);
  if (value.pred === "max" || value.pred === "min" || value.pred === "cosign_above") {
    if (!sameKeys(value, ["pred", "ptr", "value"])) return null;
    if (typeof value.value !== "string" || !DECIMAL.test(value.value)) return null;
    return { pred: value.pred, ptr: value.ptr, value: value.value, supported: true };
  }
  if (value.pred === "in") {
    if (!sameKeys(value, ["pred", "ptr", "value"]) || !Array.isArray(value.value) || value.value.length === 0) return null;
    if (!value.value.every((item) => isJsonValue(item))) return null;
    return { pred: "in", ptr: value.ptr, value: value.value, supported: true };
  }
  if (!sameKeys(value, ["pred", "ptr", "value"]) || !isJsonValue(value.value)) return null;
  return { pred: "eq", ptr: value.ptr, value: value.value, supported: true };
}

function readWindowConstraint(value: Record<string, unknown>): Constraint | null {
  if (value.ptr !== undefined && value.ptr !== null) return null;
  const keys = Object.keys(value).filter((key) => key !== "ptr");
  if (keys.length !== 2 || !keys.includes("pred") || !keys.includes("value")) return null;
  const window = readWindowValue(value.value);
  if (!window) return null;
  return { pred: "window", ptr: null, value: window, supported: true };
}

function readWindowValue(value: unknown): { nbf: number; exp: number } | null {
  if (!isPlain(value) || !sameKeys(value, ["exp", "nbf"])) return null;
  if (!integer(value.nbf) || !integer(value.exp) || value.nbf >= value.exp) return null;
  return { nbf: value.nbf, exp: value.exp };
}

function readSumMax(value: Record<string, unknown>): Constraint | null {
  if (!sameKeys(value, ["budget", "period", "pred", "ptr", "value"])) return null;
  if (typeof value.value !== "string" || !NONNEG.test(value.value)) return null;
  if (!integer(value.period) || value.period < 1) return null;
  if (typeof value.budget !== "string" || !BUDGET.test(value.budget)) return null;
  if (typeof value.ptr !== "string") return null;
  return { pred: "sum_max", ptr: value.ptr, value: value.value, period: value.period, budget: value.budget, supported: true };
}

function readDenied(value: unknown): ActionRef[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const denied: ActionRef[] = [];
  for (const item of value) {
    if (!isPlain(item) || !sameKeys(item, ["operation", "resource"])) return null;
    if (typeof item.operation !== "string" || !ACTION_TOKEN.test(item.operation)) return null;
    if (typeof item.resource !== "string" || !ACTION_TOKEN.test(item.resource)) return null;
    denied.push({ operation: item.operation, resource: item.resource });
  }
  return denied;
}

function readTimeWindow(value: unknown): TimeWindow | null | undefined {
  if (value === undefined || value === null) return null;
  if (!isPlain(value) || !sameKeys(value, ["end", "start"])) return undefined;
  if (typeof value.start !== "string" || !ISO_UTC.test(value.start)) return undefined;
  if (typeof value.end !== "string" || !ISO_UTC.test(value.end)) return undefined;
  if (value.start > value.end) return undefined;
  return { start: value.start, end: value.end };
}

function cmpDecimal(left: string, right: string): number {
  const a = decimalParts(left);
  const b = decimalParts(right);
  if (a.sign !== b.sign) return a.sign < b.sign ? -1 : 1;
  const magnitude = cmpMagnitude(a, b);
  return a.sign < 0 ? -magnitude : magnitude;
}

function decimalParts(value: string): { sign: -1 | 1; int: string; frac: string } {
  const sign = value.startsWith("-") ? -1 : 1;
  const body = sign < 0 ? value.slice(1) : value;
  const [intPart, fracPart = ""] = body.split(".");
  return { sign, int: intPart ?? "0", frac: fracPart.replace(/0+$/, "") };
}

function cmpMagnitude(
  left: { int: string; frac: string },
  right: { int: string; frac: string },
): number {
  if (left.int.length !== right.int.length) return left.int.length < right.int.length ? -1 : 1;
  if (left.int !== right.int) return left.int < right.int ? -1 : 1;
  const width = Math.max(left.frac.length, right.frac.length);
  const a = left.frac.padEnd(width, "0");
  const b = right.frac.padEnd(width, "0");
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function identical(left: unknown, right: unknown): boolean {
  if (typeof left === "number" && typeof right === "number") return JSON.stringify(left) === JSON.stringify(right);
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") return left === right;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => identical(item, right[index]));
  }
  if (!isPlain(left) || !isPlain(right)) return false;
  const a = Object.keys(left).sort();
  const b = Object.keys(right).sort();
  return a.length === b.length && a.every((key, index) => key === b[index] && identical(left[key], right[key]));
}

function isJsonValue(value: unknown, depth = 0): boolean {
  if (depth > 8) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((item) => isJsonValue(item, depth + 1));
  if (isPlain(value)) return Object.values(value).every((item) => isJsonValue(item, depth + 1));
  return false;
}

function integer(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function subset(child: string[], parent: string[]): boolean {
  return child.every((item) => parent.includes(item));
}

function push(errors: string[], code: string): void {
  if (!errors.includes(code)) errors.push(code);
}

function sameKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const present = Object.keys(value).sort();
  const expected = [...keys].sort();
  return present.length === expected.length && present.every((key, index) => key === expected[index]);
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
