import type { QueueCase } from "./cases.js";

const CASE_REF = /^[A-Z0-9-]{4,32}$/;
const NOTE = /^[A-Za-z0-9 .,'-]{0,140}$/;

export interface Ask {
  v: 1;
  caseRef: string;
  note: string;
}

export function parseAsk(caseRef: string, note: string): Ask | null {
  const cleanRef = caseRef.trim().toUpperCase();
  const cleanNote = note.trim().replace(/\s+/g, " ");
  if (!CASE_REF.test(cleanRef) || !NOTE.test(cleanNote)) return null;
  if (/you should|we recommend|i recommend|suitable for/i.test(cleanNote)) return null;
  return { v: 1, caseRef: cleanRef, note: cleanNote };
}

export function encodeAsk(ask: Ask): string {
  const bytes = new TextEncoder().encode(JSON.stringify(ask));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] ?? 0);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function decodeAsk(hash: string): Ask | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw.startsWith("ask=")) return null;
  const token = raw.slice("ask=".length);
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const pad = token.length % 4 === 0 ? "" : "=".repeat(4 - (token.length % 4));
    const binary = atob(token.replaceAll("-", "+").replaceAll("_", "/") + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { v?: unknown; caseRef?: unknown; note?: unknown };
    if (parsed.v !== 1 || typeof parsed.caseRef !== "string" || typeof parsed.note !== "string") return null;
    return parseAsk(parsed.caseRef, parsed.note);
  } catch {
    return null;
  }
}

export function askUrl(origin: string, pathname: string, ask: Ask): string {
  return `${origin}${pathname}#ask=${encodeAsk(ask)}`;
}

export function caseFromAsk(ask: Ask): QueueCase {
  const note = ask.note || "A person asked for an approval of this status. Nothing has been sent.";
  return {
    id: `ask_${ask.caseRef}`,
    caseRef: ask.caseRef,
    title: "Requested approval",
    kind: "status",
    severity: "High",
    agent: "drafter-02",
    queued: "Just now",
    summary: note,
    tool: "send_status",
    args: { caseRef: ask.caseRef, template: "pending_at_clearing" },
    whatChanges: "A status note would be logged in shadow. It would not be delivered.",
    irreversible: "Nothing leaves the firm.",
  };
}
