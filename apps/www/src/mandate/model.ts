import {
  canonical,
  digest,
  publicSamplePolicy,
  verifyDecisionRecord,
  verifyPayload,
  type DecisionCheck,
  type DecisionRecordDoc,
  type Receipt,
  type VerificationView,
} from "@gatepass/kit";
import { payloadFromHash, shareUrl } from "../../../verify/src/share.js";

export const THEME_IDS = ["letter", "rail", "filmstrip"] as const;
export type ThemeId = (typeof THEME_IDS)[number];
export const LAYOUTS = ["flow-lr", "flow-tb", "radial-from-record"] as const;
export type LayoutId = (typeof LAYOUTS)[number];
export const DENSITIES = ["comfortable", "compact", "receipt"] as const;
export type DensityId = (typeof DENSITIES)[number];
export const SURFACES = ["paper", "ink"] as const;
export type SurfaceId = (typeof SURFACES)[number];
export const MOTIONS = ["full", "subtle", "off"] as const;
export type MotionId = (typeof MOTIONS)[number];
export const STATUS_WORDS = ["Valid", "Tampered", "Revoked", "Rejected"] as const;
export type StatusWord = (typeof STATUS_WORDS)[number];
export type NodeKind = "agent" | "action" | "approver" | "record" | "policy" | "revoke";
export type EdgeKind = "permits" | "requests" | "approves" | "receipts" | "revokes" | "tampers" | "rejects" | "asks";
export type Tone = "proof" | "risk" | "soft" | "mute";
export type GraphState = "ready" | "empty" | "loading" | "error" | "partial";

export const STORAGE_KEY = "gatepass.mandateTheme";

export function publicPolicyName(id: string): string {
  return publicSamplePolicy(id) ?? id;
}

function displayRecordId(id: string): string {
  return id.includes("sample") ? "fixture record" : id;
}

export const THEME_NAME: Record<ThemeId, string> = {
  letter: "Sealed Letter",
  rail: "Circuit Rail",
  filmstrip: "Filmstrip Timeline",
};

export const THEME_SHORT: Record<ThemeId, string> = {
  letter: "Letter",
  rail: "Rail",
  filmstrip: "Filmstrip",
};

export interface MandatePrefs {
  theme: ThemeId;
  layout: LayoutId;
  density: DensityId;
  surface: SurfaceId;
  motion: MotionId;
}

export const THEME_DEFAULTS: Record<ThemeId, Pick<MandatePrefs, "layout" | "density" | "surface">> = {
  letter: { layout: "flow-lr", density: "comfortable", surface: "paper" },
  rail: { layout: "flow-lr", density: "compact", surface: "ink" },
  filmstrip: { layout: "flow-lr", density: "receipt", surface: "paper" },
};

export interface MandateField {
  label: string;
  value: string;
  mono?: boolean;
}

export interface MandateNode {
  id: string;
  kind: NodeKind;
  title: string;
  subtitle: string;
  status?: StatusWord;
  tone: Tone;
  lane: "main" | "above" | "below";
  order: number;
  anchor?: string;
  fields: MandateField[];
  search: string;
}

export interface MandateEdge {
  id: string;
  from: string;
  to: string;
  kind: EdgeKind;
  label: string;
  tone: Tone;
}

export interface MandateGraph {
  id: string;
  title: string;
  lede: string;
  synthetic: boolean;
  state: GraphState;
  banner: string | null;
  nodes: MandateNode[];
  edges: MandateEdge[];
  focusId: string | null;
  tamperableId: string | null;
  sharePayload: string | null;
}

export interface PlacedNode {
  node: MandateNode;
  x: number;
  y: number;
  w: number;
  h: number;
  visibility: "visible";
}

export interface PlacedEdge {
  edge: MandateEdge;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RailSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  tone: Tone;
}

export interface Placement {
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  rails: RailSegment[];
  guides: Array<{ cx: number; cy: number; r: number }>;
  width: number;
  height: number;
}

export const EMPTY_LEDE = "Paste a Decision Record or open a #gp= link.";

export const ISSUER_BLOCKED = {
  title: "Signing is not configured here",
  body: "This page cannot mint a record or revoke one. Hosted signing is not connected. Check a record you already have, or request access.",
};

const KIND_LABEL: Record<NodeKind, string> = {
  agent: "Agent",
  action: "Action",
  approver: "Approver",
  record: "Record",
  policy: "Policy",
  revoke: "Revoke",
};

export function kindLabel(kind: NodeKind): string {
  return KIND_LABEL[kind];
}

const argsByHash = new Map<string, string>();
let beforeGraph: () => void = () => {};

export function onBeforeGraph(fn: () => void): void {
  beforeGraph = fn;
}

export function registerArgs(args: Record<string, unknown>): string {
  const hash = digest(canonical(args));
  argsByHash.set(hash, JSON.stringify(args, null, 2));
  return hash;
}

export function argsText(hash: string): string | null {
  return argsByHash.get(hash) ?? null;
}

export function defaultPrefs(context: "apex" | "verify"): MandatePrefs {
  return prefsForTheme(context === "verify" ? "letter" : "rail", "subtle");
}

export function prefsForTheme(theme: ThemeId, motion: MotionId): MandatePrefs {
  return { theme, motion, ...THEME_DEFAULTS[theme] };
}

export function themeFromView(view: string | null): ThemeId | "graph" | null {
  if (!view) return null;
  if (view === "graph") return "graph";
  if (view === "film") return "filmstrip";
  if (view === "radar") return "rail";
  if (view === "letter" || view === "rail" || view === "filmstrip") return view;
  return null;
}

export function themeOnly(view: string | null): ThemeId | null {
  const parsed = themeFromView(view);
  if (parsed === "graph" || parsed === null) return null;
  return parsed;
}

export function wantsGraph(view: string | null): boolean {
  return themeFromView(view) !== null;
}

export function parsePrefs(raw: string | null): MandatePrefs | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const theme = coerceTheme(record.theme);
  const layout = oneOf(LAYOUTS, record.layout);
  const density = oneOf(DENSITIES, record.density);
  const surface = oneOf(SURFACES, record.surface);
  const motion = oneOf(MOTIONS, record.motion);
  if (!theme || !layout || !density || !surface || !motion) return null;
  return { theme, layout, density, surface, motion };
}

export function loadPrefs(input: { stored: string | null; view: string | null; context: "apex" | "verify" }): MandatePrefs {
  const urlTheme = themeOnly(input.view);
  const parsed = parsePrefs(input.stored);
  if (parsed && (!urlTheme || parsed.theme === urlTheme)) return parsed;
  if (urlTheme) return prefsForTheme(urlTheme, parsed?.motion ?? "subtle");
  if (parsed) return parsed;
  return defaultPrefs(input.context);
}

export function serializePrefs(prefs: MandatePrefs): string {
  return JSON.stringify({
    theme: prefs.theme,
    layout: prefs.layout,
    density: prefs.density,
    surface: prefs.surface,
    motion: prefs.motion,
  });
}

export function effectiveMotion(motion: MotionId, reduced: boolean): MotionId {
  if (!reduced) return motion;
  return motion === "off" ? "off" : "subtle";
}

export function nodeBox(kind: NodeKind, density: DensityId): { w: number; h: number } {
  const record = kind === "record";
  if (density === "compact") return record ? { w: 184, h: 86 } : { w: 150, h: 68 };
  if (density === "receipt") return record ? { w: 240, h: 120 } : { w: 176, h: 78 };
  return record ? { w: 208, h: 104 } : { w: 184, h: 84 };
}

export function placeGraph(graph: MandateGraph, prefs: Pick<MandatePrefs, "layout" | "density">): Placement {
  if (graph.nodes.length === 0) {
    return { nodes: [], edges: [], rails: [], guides: [], width: 0, height: 0 };
  }
  const slots = graph.nodes.map((node) => ({ node, box: nodeBox(node.kind, prefs.density) }));
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();
  let guideRadius = 0;
  if (prefs.layout === "radial-from-record") {
    guideRadius = layoutRadial(slots, graph.focusId, pos);
  } else {
    layoutFlow(slots, pos, prefs.density, prefs.layout === "flow-tb" ? "tb" : "lr");
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of pos.values()) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x + point.w);
    maxY = Math.max(maxY, point.y + point.h);
  }
  const pad = 28;
  const shiftX = pad - minX;
  const shiftY = pad - minY;
  const nodes: PlacedNode[] = slots.map((slot) => {
    const point = pos.get(slot.node.id);
    if (!point) throw new Error(`unplaced:${slot.node.id}`);
    return {
      node: slot.node,
      x: Math.round(point.x + shiftX),
      y: Math.round(point.y + shiftY),
      w: slot.box.w,
      h: slot.box.h,
      visibility: "visible",
    };
  });
  const byId = new Map(nodes.map((node) => [node.node.id, node]));
  const edges: PlacedEdge[] = [];
  for (const edge of graph.edges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue;
    edges.push({
      edge,
      x1: from.x + from.w / 2,
      y1: from.y + from.h / 2,
      x2: to.x + to.w / 2,
      y2: to.y + to.h / 2,
    });
  }
  const rails = railSegments(nodes, graph.edges, prefs.layout);
  const guides: Array<{ cx: number; cy: number; r: number }> = [];
  if (prefs.layout === "radial-from-record" && guideRadius > 0) {
    const focus = nodes.find((node) => node.node.id === graph.focusId) ?? nodes.find((node) => node.node.kind === "record");
    if (focus) guides.push({ cx: focus.x + focus.w / 2, cy: focus.y + focus.h / 2, r: guideRadius });
  }
  return {
    nodes,
    edges,
    rails,
    guides,
    width: Math.round(maxX + shiftX + pad),
    height: Math.round(maxY + shiftY + pad),
  };
}

export function withTeachingTamper(graph: MandateGraph, on: boolean): MandateGraph {
  if (!on || !graph.tamperableId) return graph;
  const sharePayload = graph.sharePayload;
  const withheld = {
    label: "Check",
    value: "Facts withheld. This tamper is on the page only. The link still carries the signed record.",
  };
  const nodes = graph.nodes.map((node) => {
    const fields = node.fields.filter((field) => field.label !== "Exact args");
    if (node.id !== graph.tamperableId) return { ...node, fields };
    return {
      ...node,
      status: "Tampered" as const,
      tone: "risk" as const,
      subtitle: "Tampered",
      fields: [...fields, withheld],
    };
  });
  const edges = graph.edges.map((edge) => {
    if (edge.to !== graph.tamperableId) return edge;
    if (edge.kind === "receipts" || edge.kind === "approves") {
      return { ...edge, kind: "tampers" as const, label: "tampers", tone: "risk" as const };
    }
    return edge;
  });
  return {
    ...graph,
    nodes,
    edges,
    sharePayload,
    banner: "Tampered on this page only. The copied link still has the signed record.",
  };
}

export function emptyGraph(): MandateGraph {
  return {
    id: "empty",
    title: "No record yet",
    lede: EMPTY_LEDE,
    synthetic: false,
    state: "empty",
    banner: null,
    nodes: [],
    edges: [],
    focusId: null,
    tamperableId: null,
    sharePayload: null,
  };
}

export function loadingGraph(): MandateGraph {
  const nodes: MandateNode[] = [
    skeleton("loading:agent", "agent", 0),
    skeleton("loading:action", "action", 1),
    skeleton("loading:record", "record", 2),
  ];
  return {
    id: "loading",
    title: "Checking",
    lede: "Checking the signature.",
    synthetic: false,
    state: "loading",
    banner: "Checking the signature.",
    nodes,
    edges: [
      { id: "loading:e1", from: "loading:agent", to: "loading:action", kind: "requests", label: "requests", tone: "mute" },
      { id: "loading:e2", from: "loading:action", to: "loading:record", kind: "receipts", label: "receipts", tone: "mute" },
    ],
    focusId: "loading:record",
    tamperableId: null,
    sharePayload: null,
  };
}

export function errorGraph(title: string, lede: string, extra?: { synthetic?: boolean; node?: MandateNode | null }): MandateGraph {
  const node = extra?.node;
  return {
    id: "error",
    title,
    lede,
    synthetic: extra?.synthetic === true,
    state: "error",
    banner: lede,
    nodes: node ? [node] : [],
    edges: [],
    focusId: node?.id ?? null,
    tamperableId: null,
    sharePayload: null,
  };
}

export function tamperedShell(synthetic: boolean): MandateGraph {
  return errorGraph("Tampered", "The signature does not match. Facts withheld.", {
    synthetic,
    node: {
      id: "record:tampered",
      kind: "record",
      title: "Decision Record",
      subtitle: "Tampered",
      status: "Tampered",
      tone: "risk",
      lane: "main",
      order: 0,
      fields: [{ label: "Check", value: "Facts withheld." }],
      search: "tampered record",
    },
  });
}

export function statusOf(check: DecisionCheck): StatusWord | "unread" {
  if (check.errors.includes("haps_only")) return "unread";
  if (check.errors.includes("same_party")) return "Rejected";
  if (check.record && check.ok && (check.record.revokeStatus === "revoked" || check.record.result === "revoked")) return "Revoked";
  if (!check.ok || !check.record) return "Tampered";
  return "Valid";
}

export function chainFromRecord(
  record: DecisionRecordDoc,
  status: StatusWord,
  opts: { prefix?: string; orderBase?: number } = {},
): MandateGraph {
  const prefix = opts.prefix ?? "";
  const base = opts.orderBase ?? 0;
  const actionId = `${prefix}action:${record.tool}`;
  const agentId = `${prefix}agent:${record.agentId}`;
  const policyId = `${prefix}policy:${record.policyId}`;
  const recordId = `${prefix}record:${record.id}`;
  const approverId = `${prefix}approver:${record.approverId ?? "none"}`;
  const revokeId = `${prefix}revoke:${record.id}`;
  const askId = `${prefix}ask:${record.id}`;
  const args = status === "Tampered" ? null : argsText(record.argsHash);
  const presence = presenceCopy(record.presence);
  const denied = record.result === "denied";
  const nodes: MandateNode[] = [
    {
      id: policyId,
      kind: "policy",
      title: "Policy",
      subtitle: publicPolicyName(record.policyId),
      tone: denied ? "risk" : "proof",
      lane: "above",
      order: base,
      anchor: actionId,
      fields: [
        { label: "Policy", value: `${publicPolicyName(record.policyId)} ${record.policyVersion}`, mono: true },
        { label: "Playbook version", value: record.playbookVersion, mono: true },
      ],
      search: `policy ${record.policyId} ${record.policyVersion}`,
    },
    {
      id: agentId,
      kind: "agent",
      title: "Agent",
      subtitle: record.agentId,
      tone: "proof",
      lane: "main",
      order: base,
      fields: [
        { label: "Agent", value: record.agentId, mono: true },
        { label: "Case", value: record.caseRef },
      ],
      search: `agent ${record.agentId} ${record.caseRef}`,
    },
    {
      id: actionId,
      kind: "action",
      title: record.tool,
      subtitle: shortHash(record.argsHash),
      tone: denied ? "risk" : "proof",
      lane: "main",
      order: base + 1,
      fields: [
        { label: "Tool", value: record.tool, mono: true },
        {
          label: "Exact args",
          value: args ?? "The portable record carries the argument hash, not the argument object.",
          mono: Boolean(args),
        },
        { label: "Args hash", value: record.argsHash, mono: true },
        { label: "Action hash", value: record.actionHash, mono: true },
        { label: "Case", value: record.caseRef },
      ],
      search: `action ${record.tool} ${record.argsHash} ${record.actionHash} ${record.caseRef}`,
    },
  ];
  const edges: MandateEdge[] = [
    { id: `${prefix}e:requests`, from: agentId, to: actionId, kind: "requests", label: "requests", tone: "proof" },
    denied
      ? { id: `${prefix}e:policy`, from: policyId, to: actionId, kind: "rejects", label: "rejects", tone: "risk" }
      : { id: `${prefix}e:policy`, from: policyId, to: actionId, kind: "permits", label: "permits", tone: "proof" },
  ];
  if (record.approverId) {
    nodes.push({
      id: approverId,
      kind: "approver",
      title: record.approverLabel ?? record.approverId,
      subtitle: presence,
      tone: status === "Rejected" ? "risk" : "proof",
      lane: "main",
      order: base + 2,
      fields: [
        { label: "Approver", value: record.approverLabel ?? record.approverId },
        { label: "Approver id", value: record.approverId, mono: true },
        { label: "Presence", value: presence },
      ],
      search: `approver ${record.approverLabel ?? ""} ${record.approverId} presence`,
    });
    edges.push({
      id: `${prefix}e:approves`,
      from: actionId,
      to: approverId,
      kind: status === "Rejected" ? "rejects" : "approves",
      label: status === "Rejected" ? "rejects" : "approves",
      tone: status === "Rejected" ? "risk" : "soft",
    });
    edges.push({
      id: `${prefix}e:receipts`,
      from: approverId,
      to: recordId,
      kind: "receipts",
      label: "receipts",
      tone: status === "Valid" ? "proof" : "risk",
    });
  } else {
    edges.push({
      id: `${prefix}e:receipts`,
      from: actionId,
      to: recordId,
      kind: "receipts",
      label: "receipts",
      tone: status === "Revoked" ? "risk" : "proof",
    });
  }
  nodes.push({
    id: recordId,
    kind: "record",
    title: displayRecordId(record.id),
    subtitle: status,
    status,
    tone: status === "Valid" ? "proof" : "risk",
    lane: "main",
    order: base + 3,
    fields: [
      { label: "Status", value: status },
      { label: "Record", value: displayRecordId(record.id), mono: true },
      { label: "Result", value: humanResult(record.result) },
      { label: "Policy", value: `${publicPolicyName(record.policyId)} ${record.policyVersion}`, mono: true },
      { label: "Presence", value: presence },
      { label: "Receipt", value: record.receiptId, mono: true },
      { label: "Args hash", value: record.argsHash, mono: true },
      { label: "Revoke", value: record.revokeStatus === "revoked" ? "Revoked" : "Active" },
      { label: "Chain", value: record.prevHash ? "Linked" : "First" },
    ],
    search: `record ${record.id} ${status} ${record.receiptId} ${record.argsHash}`,
  });
  if (status === "Revoked") {
    nodes.push({
      id: revokeId,
      kind: "revoke",
      title: "Revoke",
      subtitle: "Authority withdrawn",
      tone: "risk",
      lane: "below",
      order: base + 3,
      anchor: recordId,
      fields: [
        { label: "Effect", value: "This authority no longer stands." },
        { label: "Record", value: displayRecordId(record.id), mono: true },
        ...(record.prevHash ? [{ label: "Prior hash", value: record.prevHash, mono: true }] : []),
      ],
      search: `revoke ${record.id}`,
    });
    edges.push({ id: `${prefix}e:revokes`, from: revokeId, to: recordId, kind: "revokes", label: "revokes", tone: "risk" });
  }
  if (status === "Rejected") {
    nodes.push({
      id: askId,
      kind: "approver",
      title: "Ask someone else",
      subtitle: "No second approver on this record",
      tone: "soft",
      lane: "below",
      order: base + 4,
      anchor: recordId,
      fields: [
        { label: "Ask", value: "This record has no second approver." },
        { label: "Next", value: "Ask a different person before the action can stand." },
      ],
      search: "ask someone else approver",
    });
    edges.push({ id: `${prefix}e:asks`, from: recordId, to: askId, kind: "asks", label: "asks", tone: "soft" });
  }
  const partial = status === "Valid" && (denied || record.presence === "unspecified");
  return {
    id: record.id,
    title: record.caseRef,
    lede: ledeFor(record, status),
    synthetic: record.synthetic,
    state: partial ? "partial" : "ready",
    banner: bannerFor(record, status),
    nodes,
    edges,
    focusId: recordId,
    tamperableId: status === "Valid" ? recordId : null,
    sharePayload: JSON.stringify(record),
  };
}

export function graphFromCheck(check: DecisionCheck, hint: { synthetic?: boolean } = {}): MandateGraph {
  beforeGraph();
  if (check.errors.includes("haps_only")) {
    return errorGraph(
      "Not a Decision Record",
      "This file is not a GatePass Decision Record. Permission, playbook, and revoke are not in it.",
    );
  }
  const status = statusOf(check);
  if (status === "Rejected" && check.record) return chainFromRecord(check.record, "Rejected");
  if (status === "Revoked" && check.record) return chainFromRecord(check.record, "Revoked");
  if (status === "Valid" && check.record) return chainFromRecord(check.record, "Valid");
  return tamperedShell(hint.synthetic === true || check.record?.synthetic === true);
}

export function graphFromVerification(view: VerificationView, focusId?: string): MandateGraph {
  beforeGraph();
  if (view.tone === "rejected" || view.receipts.length === 0) {
    const tooBig = view.errors.includes("payload_too_large");
    const broken = view.errors.includes("chain_broken");
    const title = tooBig ? "Too large to check here" : broken ? "These receipts do not link" : "Cannot check this payload";
    const lede = tooBig
      ? "That payload is too large to check here."
      : "Facts are withheld. Paste a Decision Record or open a #gp= link.";
    return errorGraph(title, lede);
  }
  const focus = view.receipts.find((receipt) => receipt.id === focusId) ?? view.receipts[view.receipts.length - 1];
  if (!focus) return emptyGraph();
  return chainFromReceipt(focus, view);
}

export function graphFromPayload(text: string): MandateGraph {
  beforeGraph();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return errorGraph("Cannot read this record", "This is not JSON this page can check. Paste a Decision Record or open a #gp= link.");
  }
  if (isDecision(parsed)) return graphFromCheck(verifyDecisionRecord(parsed), { synthetic: parsed.synthetic });
  return graphFromVerification(verifyPayload(parsed));
}

export function graphFromHash(hash: string): MandateGraph | null {
  const text = payloadFromHash(hash);
  if (!text) return null;
  return graphFromPayload(text);
}

export function canonicalShareUrl(origin: string, pathname: string, payload: string | null): string {
  const url = shareUrl(origin, pathname, payload);
  const hashAt = url.indexOf("#");
  const before = hashAt >= 0 ? url.slice(0, hashAt) : url;
  if (before.includes("?")) throw new Error("canonical share must not carry a query");
  return url;
}

export function graphViewUrl(origin: string, pathname: string, theme: ThemeId, payload: string | null): string {
  const base = canonicalShareUrl(origin, pathname, payload);
  const hashAt = base.indexOf("#");
  const hash = hashAt >= 0 ? base.slice(hashAt) : "";
  const path = hashAt >= 0 ? base.slice(0, hashAt) : base;
  return `${path}?view=${theme}${hash}`;
}

export function proofAndRisk(graph: MandateGraph): { proof: boolean; risk: boolean } {
  const proof = graph.edges.some((edge) => edge.tone === "proof") || graph.nodes.some((node) => node.status === "Valid");
  const risk =
    graph.edges.some((edge) => edge.tone === "risk" || edge.tone === "soft") ||
    graph.nodes.some((node) => node.status === "Tampered" || node.status === "Revoked" || node.status === "Rejected");
  return { proof, risk };
}

export function shortHash(value: string): string {
  const prefix = value.startsWith("sha256:") ? "sha256:" : "";
  const body = value.slice(prefix.length);
  if (body.length <= 18) return value;
  return `${prefix}${body.slice(0, 8)}…${body.slice(-4)}`;
}

function chainFromReceipt(receipt: Receipt, view: VerificationView): MandateGraph {
  const revoked = receipt.result === "revoked";
  const unknown = view.tone === "unknown_issuer";
  const status: StatusWord | undefined = unknown ? undefined : revoked ? "Revoked" : "Valid";
  const prefix = `${receipt.id}:`;
  const agentId = `${prefix}agent:${receipt.agentId}`;
  const actionId = `${prefix}action:${receipt.action}`;
  const recordId = `${prefix}record:${receipt.id}`;
  const approverId = `${prefix}approver:${receipt.approverRef ?? "none"}`;
  const args = argsText(receipt.argsHash);
  const nodes: MandateNode[] = [
    {
      id: agentId,
      kind: "agent",
      title: "Agent",
      subtitle: receipt.agentId,
      tone: "proof",
      lane: "main",
      order: 0,
      fields: [
        { label: "Agent", value: `${receipt.agentId} · ${receipt.agentRole}`, mono: true },
        { label: "Case", value: receipt.caseRef },
      ],
      search: `agent ${receipt.agentId} ${receipt.caseRef}`,
    },
    {
      id: actionId,
      kind: "action",
      title: receipt.action,
      subtitle: shortHash(receipt.argsHash),
      tone: "proof",
      lane: "main",
      order: 1,
      fields: [
        { label: "Tool", value: receipt.action, mono: true },
        {
          label: "Exact args",
          value: args ?? "The portable record carries the argument hash, not the argument object.",
          mono: Boolean(args),
        },
        { label: "Args hash", value: receipt.argsHash, mono: true },
        { label: "Action hash", value: receipt.actionHash, mono: true },
      ],
      search: `action ${receipt.action} ${receipt.argsHash} ${receipt.actionHash}`,
    },
  ];
  const edges: MandateEdge[] = [
    { id: `${prefix}e:requests`, from: agentId, to: actionId, kind: "requests", label: "requests", tone: "proof" },
  ];
  if (receipt.approverRef) {
    nodes.push({
      id: approverId,
      kind: "approver",
      title: receipt.approverLabel ?? receipt.approverRef,
      subtitle: "Presence is not a separate field on this receipt.",
      tone: "proof",
      lane: "main",
      order: 2,
      fields: [
        { label: "Approver", value: receipt.approverLabel ?? receipt.approverRef },
        { label: "Approver id", value: receipt.approverRef, mono: true },
        { label: "Presence", value: "Presence is not a separate field on this receipt." },
      ],
      search: `approver ${receipt.approverLabel ?? ""} ${receipt.approverRef}`,
    });
    edges.push({
      id: `${prefix}e:approves`,
      from: actionId,
      to: approverId,
      kind: "approves",
      label: "approves",
      tone: "soft",
    });
    edges.push({
      id: `${prefix}e:receipts`,
      from: approverId,
      to: recordId,
      kind: "receipts",
      label: "receipts",
      tone: revoked ? "risk" : "proof",
    });
  } else {
    edges.push({
      id: `${prefix}e:receipts`,
      from: actionId,
      to: recordId,
      kind: "receipts",
      label: "receipts",
      tone: revoked ? "risk" : "proof",
    });
  }
  nodes.push({
    id: recordId,
    kind: "record",
    title: displayRecordId(receipt.id),
    subtitle: status ?? "Signer not recognized",
    status,
    tone: status === "Valid" ? "proof" : status ? "risk" : "mute",
    lane: "main",
    order: 3,
    fields: [
      { label: "Receipt", value: displayRecordId(receipt.id), mono: true },
      { label: "Result", value: humanResult(receipt.result) },
      { label: "Args hash", value: receipt.argsHash, mono: true },
      { label: "Action hash", value: receipt.actionHash, mono: true },
    ],
    search: `record ${receipt.id} ${status ?? "unknown"}`,
  });
  if (revoked && status === "Revoked") {
    const revokeId = `${prefix}revoke:${receipt.id}`;
    nodes.push({
      id: revokeId,
      kind: "revoke",
      title: "Revoke",
      subtitle: "Authority withdrawn",
      tone: "risk",
      lane: "below",
      order: 3,
      anchor: recordId,
      fields: [{ label: "Effect", value: "This authority no longer stands." }],
      search: `revoke ${receipt.id}`,
    });
    edges.push({ id: `${prefix}e:revokes`, from: revokeId, to: recordId, kind: "revokes", label: "revokes", tone: "risk" });
  }
  const extra = view.receipts.length > 1 ? ` This chain has ${view.receipts.length} receipts. The canvas shows the one in focus.` : "";
  const banner = unknown
    ? `The signature matches. This page does not recognize the signer.${extra}`
    : revoked
      ? `Revoked. The signature still matches. This authority no longer stands.${extra}`
      : extra.trim() || null;
  return {
    id: receipt.id,
    title: receipt.caseRef,
    lede: unknown ? `${receipt.caseRef}. Signer not recognized.` : ledeForReceipt(receipt, status ?? "Valid"),
    synthetic: view.synthetic || receipt.synthetic,
    state: unknown ? "partial" : "ready",
    banner,
    nodes,
    edges,
    focusId: recordId,
    tamperableId: status === "Valid" ? recordId : null,
    sharePayload: JSON.stringify({ chain: view.receipts, focusId: receipt.id }),
  };
}

function ledeForReceipt(receipt: Receipt, status: StatusWord): string {
  if (status === "Revoked") return `${receipt.caseRef}. Revoked. The signature still matches.`;
  return `${receipt.caseRef}. ${receipt.action}. The receipt is ${status}.`;
}

function ledeFor(record: DecisionRecordDoc, status: StatusWord): string {
  if (status === "Valid" && record.result === "denied") {
    return `${record.caseRef}. Policy denied ${record.tool}. The signed denial is Valid.`;
  }
  if (status === "Valid") return `${record.caseRef}. ${record.tool}. The record is Valid.`;
  if (status === "Revoked") return `${record.caseRef}. Revoked. The signature still matches.`;
  if (status === "Rejected") return `${record.caseRef}. Rejected. The requester and the approver are the same party.`;
  return `${record.caseRef}. Tampered. Facts withheld.`;
}

function bannerFor(record: DecisionRecordDoc, status: StatusWord): string | null {
  if (status === "Valid" && record.result === "denied") {
    return "The policy denied this action. The signature of that denial matches. Presence was not recorded.";
  }
  if (status === "Valid" && record.presence === "unspecified") {
    return "Presence was not recorded. The signature still matches.";
  }
  if (status === "Revoked") return "Revoked. The signature still matches. This authority no longer stands.";
  if (status === "Rejected") return "Rejected. The requester and the approver are the same party.";
  return null;
}

function presenceCopy(value: DecisionRecordDoc["presence"]): string {
  if (value === "software") return "Software check. Not a passkey.";
  if (value === "unspecified") return "Presence was not recorded.";
  if (value === "webauthn_local") return "Local browser check.";
  return "Presence label is a stub. Not a passkey product.";
}

function humanResult(value: string): string {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function skeleton(id: string, kind: NodeKind, order: number): MandateNode {
  return {
    id,
    kind,
    title: kindLabel(kind),
    subtitle: "Checking",
    tone: "mute",
    lane: "main",
    order,
    fields: [],
    search: "checking",
  };
}

function layoutFlow(
  slots: Array<{ node: MandateNode; box: { w: number; h: number } }>,
  pos: Map<string, { x: number; y: number; w: number; h: number }>,
  density: DensityId,
  axis: "lr" | "tb",
): void {
  const g = density === "compact" ? 36 : density === "receipt" ? 56 : 44;
  const main = slots
    .filter((slot) => slot.node.lane === "main")
    .sort((a, b) => a.node.order - b.node.order || a.node.id.localeCompare(b.node.id));
  let cursor = 0;
  const mainPos = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const slot of main) {
    const point = {
      x: axis === "lr" ? cursor : 0,
      y: axis === "tb" ? cursor : 0,
      w: slot.box.w,
      h: slot.box.h,
    };
    pos.set(slot.node.id, point);
    mainPos.set(slot.node.id, point);
    cursor += (axis === "lr" ? slot.box.w : slot.box.h) + g;
  }
  for (const slot of slots) {
    if (slot.node.lane === "main") continue;
    const anchor = (slot.node.anchor ? mainPos.get(slot.node.anchor) : undefined) ?? mainPos.values().next().value;
    const ax = anchor?.x ?? 0;
    const ay = anchor?.y ?? 0;
    const aw = anchor?.w ?? slot.box.w;
    const ah = anchor?.h ?? slot.box.h;
    if (axis === "lr") {
      const y = slot.node.lane === "above" ? ay - g - slot.box.h : ay + ah + g;
      pos.set(slot.node.id, { x: ax, y, w: slot.box.w, h: slot.box.h });
    } else {
      const x = slot.node.lane === "above" ? ax - g - slot.box.w : ax + aw + g;
      pos.set(slot.node.id, { x, y: ay, w: slot.box.w, h: slot.box.h });
    }
  }
}

function layoutRadial(
  slots: Array<{ node: MandateNode; box: { w: number; h: number } }>,
  focusId: string | null,
  pos: Map<string, { x: number; y: number; w: number; h: number }>,
): number {
  const focus = slots.find((slot) => slot.node.id === focusId) ?? slots.find((slot) => slot.node.kind === "record") ?? slots[0];
  if (!focus) return 0;
  const rest = slots.filter((slot) => slot !== focus);
  const radius = Math.max(230, rest.length * 48);
  pos.set(focus.node.id, { x: -focus.box.w / 2, y: -focus.box.h / 2, w: focus.box.w, h: focus.box.h });
  rest.forEach((slot, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / Math.max(rest.length, 1);
    pos.set(slot.node.id, {
      x: Math.cos(angle) * radius - slot.box.w / 2,
      y: Math.sin(angle) * radius - slot.box.h / 2,
      w: slot.box.w,
      h: slot.box.h,
    });
  });
  return radius;
}

function railSegments(nodes: PlacedNode[], edges: MandateEdge[], layout: LayoutId): RailSegment[] {
  if (layout === "radial-from-record") return [];
  const main = nodes
    .filter((node) => node.node.lane === "main")
    .sort((a, b) => a.node.order - b.node.order || a.node.id.localeCompare(b.node.id));
  const rails: RailSegment[] = [];
  for (let index = 1; index < main.length; index += 1) {
    const prev = main[index - 1];
    const next = main[index];
    if (!prev || !next) continue;
    const edge = edges.find(
      (item) =>
        (item.from === prev.node.id && item.to === next.node.id) || (item.from === next.node.id && item.to === prev.node.id),
    );
    rails.push({
      x1: prev.x + prev.w / 2,
      y1: prev.y + prev.h / 2,
      x2: next.x + next.w / 2,
      y2: next.y + next.h / 2,
      tone: edge?.tone ?? "mute",
    });
  }
  return rails;
}

function coerceTheme(value: unknown): ThemeId | null {
  if (value === "film") return "filmstrip";
  if (value === "radar") return "rail";
  if (value === "letter" || value === "rail" || value === "filmstrip") return value;
  return null;
}

function oneOf<T extends string>(allowed: readonly T[], value: unknown): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

function isDecision(value: unknown): value is DecisionRecordDoc {
  return Boolean(value) && typeof value === "object" && (value as { kind?: string }).kind === "gatepass.decision";
}
