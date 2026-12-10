import { el } from "../dom.js";
import { icon, iconForTone } from "../icons.js";

export type Tone = "valid" | "widened" | "revoked" | "tampered" | "denied" | "held" | "pending" | "expired" | "neutral";

const TONES = new Set<Tone>(["valid", "widened", "revoked", "tampered", "denied", "held", "pending", "expired", "neutral"]);

export function toneForStatus(status: string): Tone {
  if (status === "approved" || status === "intact" || status === "valid") return "valid";
  if (status === "widened") return "widened";
  if (status === "revoked") return "revoked";
  if (status === "pending" || status === "held" || status === "loading") return "held";
  if (status === "denied") return "denied";
  if (status === "expired") return "expired";
  if (status === "empty" || status === "none" || status === "neutral") return "neutral";
  if (
    status === "tampered" ||
    status === "broken" ||
    status === "error" ||
    status === "malformed"
  ) {
    return "tampered";
  }
  return "neutral";
}

export function badge(doc: Document, tone: string, label: string): HTMLSpanElement {
  const safe: Tone = TONES.has(tone as Tone) ? (tone as Tone) : toneForStatus(tone);
  return el(
    doc,
    "span",
    { class: `gp-badge gp-badge-${safe}` },
    icon(doc, iconForTone(safe === "neutral" ? "empty" : safe)),
    el(doc, "span", {}, label),
  );
}
