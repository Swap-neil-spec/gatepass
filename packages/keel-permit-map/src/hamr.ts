/**
 * Local reading of draft-hamr-oauth-agent-delegation-04 attenuation.
 * Sections 6, 7, 8, 9.1, 9.2, 10.1, 10.2, and 13 step 2.
 * This is not an Agent-Delegation header parser and it does not check signatures.
 */

const MAX_INT = 9007199254740991n;
const DURATION = /^P(0|[1-9][0-9]*)([DY])$/;
const ACTION_RANK: Record<string, number> = { r: 0, w: 1, x: 2 };
const SOURCE_RANK: Record<string, number> = { method: 0, declared: 1 };

export interface FloorValues {
  subjectClass?: "interactive" | "machine";
  tenureDays?: bigint;
  credentialAgeDays?: bigint;
  ageMin?: number;
  actionClass?: number;
  classSource?: number;
  rBudget?: number;
  wBudget?: number;
  xBudget?: number;
}

export interface HamrState {
  scope: string[] | null;
  scopeInvalid: boolean;
  expiresAt: number | null;
  expiresState: "absent" | "number" | "invalid";
  floors: FloorValues;
  declaredAxes: string[];
  unknownAxes: string[];
  floorsInvalid: boolean;
  maxChainLinks: number | null;
  maxChainLinksInvalid: boolean;
}

export interface HamrLink {
  scope: string[];
  scopeInvalid: boolean;
  expiresAt: number | null;
  expiresState: "absent" | "number" | "invalid";
  floors: FloorValues;
  declaredAxes: string[];
  unknownAxes: string[];
  floorsInvalid: boolean;
}

export interface HamrRequest {
  actionClass: "r" | "w" | "x";
  spent?: { r?: number; w?: number; x?: number };
}

export function emptyHamr(): HamrState {
  return {
    scope: null,
    scopeInvalid: false,
    expiresAt: null,
    expiresState: "absent",
    floors: {},
    declaredAxes: [],
    unknownAxes: [],
    floorsInvalid: false,
    maxChainLinks: null,
    maxChainLinksInvalid: false,
  };
}

export function readHamr(bag: Record<string, unknown>): HamrState {
  const state = emptyHamr();
  if ("scope" in bag) readScope(bag.scope, state);
  if ("expires_at" in bag) readExpiry(bag.expires_at, state);
  if ("floors" in bag) readFloors(bag.floors, state);
  if ("max_chain_links" in bag) readCap(bag.max_chain_links, state);
  return state;
}

export function hamrChainErrors(
  links: Array<HamrLink | null>,
  options: { broken: boolean; now?: number; request?: HamrRequest },
): string[] {
  const errors: string[] = [];
  if (options.broken) push(errors, "chain_unresolved");
  const present = links.filter((link): link is HamrLink => link !== null);
  for (const link of present) {
    if (link.scopeInvalid) push(errors, "scope_invalid");
    if (link.floorsInvalid) push(errors, "floor_invalid");
    if (link.unknownAxes.length > 0) push(errors, "unknown_axis");
    if (link.expiresState === "invalid") push(errors, "expiry_invalid");
  }
  const expiryProjected = present.some((link) => link.expiresState !== "absent");
  if (expiryProjected && present.some((link) => link.expiresState === "absent")) push(errors, "expiry_missing");
  const comparable = !options.broken && links.every((link) => link !== null);
  if (comparable) {
    for (let i = 0; i < links.length - 1; i += 1) {
      compareHop(links[i] as HamrLink, links[i + 1] as HamrLink, errors);
    }
  }
  if (options.now !== undefined) {
    for (const link of present) {
      if (link.expiresState === "number" && link.expiresAt !== null && options.now > link.expiresAt) {
        push(errors, "expired");
      }
    }
  }
  const leaf = links[0];
  if (options.request && leaf && comparable) admit(leaf, options.request, errors);
  return errors;
}

function compareHop(child: HamrLink, parent: HamrLink, errors: string[]): void {
  if (!child.scopeInvalid && !parent.scopeInvalid) {
    const parentScope = new Set(parent.scope);
    if (child.scope.some((item) => !parentScope.has(item))) push(errors, "scope_wider");
  }
  if (child.expiresState === "number" && parent.expiresState === "number" && child.expiresAt !== null && parent.expiresAt !== null) {
    if (child.expiresAt > parent.expiresAt) push(errors, "expiry_extended");
  }
  compareFloors(child, parent, errors);
}

function compareFloors(child: HamrLink, parent: HamrLink, errors: string[]): void {
  const left = child.floors;
  const right = parent.floors;
  if (right.subjectClass !== undefined) {
    if (!child.declaredAxes.includes("subjectClass")) push(errors, "floor_omitted");
    else if (left.subjectClass !== undefined && left.subjectClass !== right.subjectClass) push(errors, "floor_not_equal");
  }
  compareMin(left.tenureDays, right.tenureDays, child.declaredAxes.includes("tenureMin"), errors);
  compareMin(left.credentialAgeDays, right.credentialAgeDays, child.declaredAxes.includes("credentialAgeMin"), errors);
  compareMin(left.ageMin, right.ageMin, child.declaredAxes.includes("ageMin"), errors);
  if (right.actionClass !== undefined) {
    if (!child.declaredAxes.includes("actionClass")) push(errors, "floor_omitted");
    else if (left.actionClass !== undefined && left.actionClass > right.actionClass) push(errors, "action_class_raised");
  }
  if (right.classSource !== undefined) {
    if (!child.declaredAxes.includes("classSource")) push(errors, "floor_omitted");
    else if (left.classSource !== undefined && left.classSource > right.classSource) push(errors, "class_source_loosened");
  }
  compareMax(left.rBudget, right.rBudget, child.declaredAxes.includes("rBudget"), errors);
  compareMax(left.wBudget, right.wBudget, child.declaredAxes.includes("wBudget"), errors);
  compareMax(left.xBudget, right.xBudget, child.declaredAxes.includes("xBudget"), errors);
}

function compareMin(
  child: bigint | number | undefined,
  parent: bigint | number | undefined,
  declared: boolean,
  errors: string[],
): void {
  if (parent === undefined) return;
  if (!declared) {
    push(errors, "floor_omitted");
    return;
  }
  if (child !== undefined && child < parent) push(errors, "floor_loosened");
}

function compareMax(child: number | undefined, parent: number | undefined, declared: boolean, errors: string[]): void {
  if (parent === undefined) return;
  if (!declared) {
    push(errors, "floor_omitted");
    return;
  }
  if (child !== undefined && child > parent) push(errors, "budget_raised");
}

function admit(leaf: HamrLink, request: HamrRequest, errors: string[]): void {
  const asked = ACTION_RANK[request.actionClass];
  if (asked === undefined) return;
  if (leaf.floors.actionClass !== undefined && asked > leaf.floors.actionClass) push(errors, "request_class_exceeds");
  const limit = budget(leaf.floors, request.actionClass);
  const spent = request.spent?.[request.actionClass];
  if (spent === undefined) return;
  if (typeof spent !== "number" || !Number.isSafeInteger(spent) || spent < 0) {
    push(errors, "budget_count_invalid");
    return;
  }
  if (limit !== undefined && spent >= limit) push(errors, "budget_exhausted");
}

function budget(floors: FloorValues, action: "r" | "w" | "x"): number | undefined {
  if (action === "r") return floors.rBudget;
  if (action === "w") return floors.wBudget;
  return floors.xBudget;
}

function readScope(value: unknown, state: HamrState): void {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    state.scopeInvalid = true;
    return;
  }
  state.scope = value;
}

function readExpiry(value: unknown, state: HamrState): void {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    state.expiresAt = value;
    state.expiresState = "number";
    return;
  }
  state.expiresState = "invalid";
}

function readCap(value: unknown, state: HamrState): void {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    state.maxChainLinks = value;
    return;
  }
  state.maxChainLinksInvalid = true;
}

function readFloors(value: unknown, state: HamrState): void {
  if (!isPlain(value)) {
    state.floorsInvalid = true;
    return;
  }
  const floors: FloorValues = {};
  const declaredAxes: string[] = [];
  for (const [key, raw] of Object.entries(value)) {
    if (key === "subjectClass" || key === "tenureMin" || key === "credentialAgeMin" || key === "ageMin" || key === "actionClass" || key === "classSource" || key === "rBudget" || key === "wBudget" || key === "xBudget") {
      declaredAxes.push(key);
    }
    if (key === "subjectClass") {
      if (raw !== "interactive" && raw !== "machine") state.floorsInvalid = true;
      else floors.subjectClass = raw;
    } else if (key === "tenureMin") assignDuration(raw, floors, "tenureDays", state);
    else if (key === "credentialAgeMin") assignDuration(raw, floors, "credentialAgeDays", state);
    else if (key === "ageMin") assignCount(raw, floors, "ageMin", state);
    else if (key === "actionClass") {
      if (typeof raw !== "string" || ACTION_RANK[raw] === undefined) state.floorsInvalid = true;
      else floors.actionClass = ACTION_RANK[raw];
    } else if (key === "classSource") {
      if (typeof raw !== "string" || SOURCE_RANK[raw] === undefined) state.floorsInvalid = true;
      else floors.classSource = SOURCE_RANK[raw];
    } else if (key === "rBudget") assignCount(raw, floors, "rBudget", state);
    else if (key === "wBudget") assignCount(raw, floors, "wBudget", state);
    else if (key === "xBudget") assignCount(raw, floors, "xBudget", state);
    else state.unknownAxes.push(key);
  }
  state.floors = floors;
  state.declaredAxes = declaredAxes;
}

function assignDuration(value: unknown, floors: FloorValues, key: "tenureDays" | "credentialAgeDays", state: HamrState): void {
  const days = durationDays(value);
  if (days === null) {
    state.floorsInvalid = true;
    return;
  }
  floors[key] = days;
}

function assignCount(value: unknown, floors: FloorValues, key: "ageMin" | "rBudget" | "wBudget" | "xBudget", state: HamrState): void {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    state.floorsInvalid = true;
    return;
  }
  floors[key] = value;
}

function durationDays(value: unknown): bigint | null {
  if (typeof value !== "string") return null;
  const match = DURATION.exec(value);
  if (!match?.[1] || !match[2]) return null;
  const count = BigInt(match[1]);
  if (count > MAX_INT) return null;
  return match[2] === "Y" ? count * 365n : count;
}

function push(errors: string[], code: string): void {
  if (!errors.includes(code)) errors.push(code);
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
