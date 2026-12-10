import actionAllowed from "../../../gatepass-verify/fixtures/action/published/001-allowed.json";
import actionBlocked from "../../../gatepass-verify/fixtures/action/published/002-blocked.json";
import hapsExpired from "../../../gatepass-verify/fixtures/haps/expired.json";
import hapsValid from "../../../gatepass-verify/fixtures/haps/valid.json";
import denied from "../../../gatepass-verify/fixtures/keel/denied.json";
import equal from "../../../gatepass-verify/fixtures/keel/equal.json";
import expired from "../../../gatepass-verify/fixtures/keel/expired.json";
import narrow from "../../../gatepass-verify/fixtures/keel/narrow.json";
import pending from "../../../gatepass-verify/fixtures/keel/pending.json";
import revoked from "../../../gatepass-verify/fixtures/keel/revoked-parent.json";
import tampered from "../../../gatepass-verify/fixtures/keel/tampered-binding.json";
import widened from "../../../gatepass-verify/fixtures/keel/widened.json";
import { mandateFromBundle } from "./model/mandate.js";
import { timelineFromReceipts, type GateCard, type TimelineSource } from "./model/timeline.js";
import { renderMandate, renderTimeline } from "./view.js";

const KEEL_NOW = "2026-06-01T00:00:00Z";
const HAPS_FRESH = "2026-01-09T00:01:00Z";
const HAPS_LATE = "2026-01-09T00:03:00Z";

const sources: TimelineSource[] = [
  { id: "haps-fresh", raw: hapsValid, now: HAPS_FRESH },
  { id: "haps-late", raw: hapsExpired, now: HAPS_LATE },
  { id: "pending", raw: pending, now: KEEL_NOW },
  { id: "denied", raw: denied, now: KEEL_NOW },
  { id: "narrow", raw: narrow, now: KEEL_NOW },
  { id: "blocked", raw: actionBlocked, now: KEEL_NOW },
  { id: "allowed", raw: actionAllowed, now: KEEL_NOW },
  { id: "revoked", raw: revoked, now: KEEL_NOW },
  { id: "widened", raw: widened, now: KEEL_NOW },
  { id: "tampered", raw: tampered, now: KEEL_NOW },
  { id: "expired", raw: expired, now: KEEL_NOW },
];

export const trees = [
  { id: "narrow", label: "Narrower than the parent", raw: narrow },
  { id: "equal", label: "Same limits", raw: equal },
  { id: "widened", label: "Wider than allowed", raw: widened },
  { id: "revoked", label: "Withdrawn parent", raw: revoked },
];

export function loadLibrary() {
  const cards = timelineFromReceipts(sources);
  return {
    cards,
    trees,
    mandateFromBundle,
    renderMandate,
    renderTimeline,
    rawFor(card: GateCard): unknown {
      const source = sources.find((item) => card.id === item.id || card.id.startsWith(`${item.id}:`));
      if (!source || !isRecord(source.raw) || !Array.isArray(source.raw["permits"])) return source?.raw ?? null;
      const permitId = card.id.slice(source.id.length + 1);
      const permit = source.raw["permits"].find((item) => isRecord(item) && item["id"] === permitId);
      return permit ?? source.raw;
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export type Library = ReturnType<typeof loadLibrary>;
