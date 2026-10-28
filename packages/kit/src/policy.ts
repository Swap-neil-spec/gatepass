import type { Effect, EffectDecision, Policy, ToolRule } from "./types.js";
import { FIELD_NAME, isPlainObject, LOWER_ID, TOOL_NAME } from "./shape.js";

export const EFFECTS: Effect[] = ["read", "draft", "send", "close", "delete", "money", "permission"];

const DECISIONS = new Set<EffectDecision>(["standing", "require_approval", "deny"]);
const ALWAYS_DENY: Effect[] = ["delete", "money", "permission"];
const POLICY_KEYS = new Set([
  "id",
  "version",
  "notes",
  "approvalWindowSeconds",
  "tools",
  "effects",
  "advice",
  "closeConfirmation",
]);

export function parsePolicy(input: unknown): Policy {
  if (!isPlainObject(input)) fail("shape");
  for (const key of Object.keys(input)) {
    if (!POLICY_KEYS.has(key)) fail("unknown_key");
  }
  const id = requireString(input.id, LOWER_ID, "id");
  const version = requireString(input.version, /^\d{4}-\d{2}-\d{2}$/, "version");
  if (typeof input.notes !== "string" || input.notes.length < 20 || input.notes.length > 400) fail("notes");
  if (!input.notes.toLowerCase().includes("not legal advice")) fail("notes");
  const approvalWindowSeconds = input.approvalWindowSeconds;
  if (
    typeof approvalWindowSeconds !== "number" ||
    !Number.isInteger(approvalWindowSeconds) ||
    approvalWindowSeconds < 30 ||
    approvalWindowSeconds > 3600
  ) {
    fail("window");
  }

  const tools = parseTools(input.tools);
  const effects = parseEffects(input.effects);
  for (const effect of ALWAYS_DENY) {
    if (effects[effect] !== "deny") fail("hard_deny");
  }
  for (const rule of Object.values(tools)) {
    if (ALWAYS_DENY.includes(rule.effect) && rule.decision !== undefined && rule.decision !== "deny") {
      fail("hard_deny");
    }
  }

  const advice = parseAdvice(input.advice);
  const closeConfirmation = parseClose(input.closeConfirmation, tools);

  return {
    id,
    version,
    notes: input.notes,
    approvalWindowSeconds,
    tools,
    effects,
    advice,
    closeConfirmation,
  };
}

export function findAdvice(args: Record<string, unknown>, phrases: string[]): string | null {
  const texts: string[] = [];
  collectStrings(args, 0, texts);
  const haystack = normalizeText(texts.join(" "));
  if (haystack.length > 20000) throw new Error("advice_unbounded");
  for (const phrase of phrases) {
    if (haystack.includes(phrase)) return phrase;
  }
  return null;
}

function parseTools(input: unknown): Record<string, ToolRule> {
  if (!isPlainObject(input)) fail("tools");
  const tools: Record<string, ToolRule> = {};
  const names = Object.keys(input);
  if (names.length === 0) fail("tools");
  for (const name of names) {
    if (!TOOL_NAME.test(name) || name === "revoke") fail("tool_name");
    const rule = input[name];
    if (!isPlainObject(rule)) fail("tool");
    for (const key of Object.keys(rule)) {
      if (key !== "effect" && key !== "decision") fail("tool");
    }
    if (!isEffect(rule.effect)) fail("effect");
    let decision: EffectDecision | undefined;
    if (rule.decision !== undefined) {
      if (!isDecision(rule.decision)) fail("decision");
      decision = rule.decision;
    }
    tools[name] = decision ? { effect: rule.effect, decision } : { effect: rule.effect };
  }
  return tools;
}

function parseEffects(input: unknown): Record<Effect, EffectDecision> {
  if (!isPlainObject(input)) fail("effects");
  const keys = Object.keys(input);
  if (keys.length !== EFFECTS.length) fail("effects");
  const effects = {} as Record<Effect, EffectDecision>;
  for (const effect of EFFECTS) {
    if (!isDecision(input[effect])) fail("effects");
    effects[effect] = input[effect];
  }
  return effects;
}

function parseAdvice(input: unknown): Policy["advice"] {
  if (!isPlainObject(input)) fail("advice");
  if (!Array.isArray(input.appliesTo) || !Array.isArray(input.phrases)) fail("advice");
  const appliesTo: Effect[] = [];
  for (const effect of input.appliesTo) {
    if (!isEffect(effect) || appliesTo.includes(effect)) fail("advice");
    appliesTo.push(effect);
  }
  const phrases: string[] = [];
  for (const phrase of input.phrases) {
    if (typeof phrase !== "string" || phrase !== phrase.toLowerCase() || phrase.trim() !== phrase) fail("phrase");
    if (phrase.length < 4 || phrase.length > 80 || phrases.includes(phrase)) fail("phrase");
    phrases.push(phrase);
  }
  return { appliesTo, phrases };
}

function parseClose(input: unknown, tools: Record<string, ToolRule>): Policy["closeConfirmation"] {
  if (!isPlainObject(input)) fail("close");
  if (typeof input.tool !== "string" || !tools[input.tool]) fail("close");
  if (typeof input.field !== "string" || !FIELD_NAME.test(input.field)) fail("close");
  if (input.equals !== true) fail("close");
  return { tool: input.tool, field: input.field, equals: true };
}

function collectStrings(value: unknown, depth: number, acc: string[]): void {
  if (depth > 8) throw new Error("args_too_deep");
  if (typeof value === "string") {
    acc.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, depth + 1, acc);
    return;
  }
  if (isPlainObject(value)) {
    for (const key of Object.keys(value)) {
      if (key === "__proto__" || key === "prototype" || key === "constructor") throw new Error("bad_key");
      collectStrings(value[key], depth + 1, acc);
    }
  }
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, " ")
    .replace(/[_./-]+/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function requireString(value: unknown, pattern: RegExp, detail: string): string {
  if (typeof value !== "string" || !pattern.test(value)) fail(detail);
  return value;
}

function isEffect(value: unknown): value is Effect {
  return typeof value === "string" && EFFECTS.includes(value as Effect);
}

function isDecision(value: unknown): value is EffectDecision {
  return typeof value === "string" && DECISIONS.has(value as EffectDecision);
}

function fail(detail: string): never {
  throw new Error(`policy_invalid:${detail}`);
}

export function effectOf(policy: Policy, tool: string): Effect | null {
  return policy.tools[tool]?.effect ?? null;
}
