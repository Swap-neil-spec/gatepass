const NS = "http://www.w3.org/2000/svg";

const PATHS: Record<string, string> = {
  valid:
    '<circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" stroke-width="1.5"></circle><path d="M8.2 12.2 10.6 14.6 15.8 9.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>',
  tampered:
    '<circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3.2 2.4"></circle><path d="M12 8.2v4.4M12 15.8h.01" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path>',
  revoked:
    '<circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" stroke-width="1.5"></circle><path d="M7.6 16.4 16.4 7.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path>',
  rejected:
    '<circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" stroke-width="1.5"></circle><path d="M9 9l6 6M15 9l-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path>',
  pending:
    '<circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" stroke-width="1.5"></circle><path d="M12 8.2V12l2.6 1.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>',
};

const CLASS_FOR: Record<string, string> = {
  valid: "status-valid",
  verified: "status-valid",
  tampered: "status-tampered",
  invalid: "status-tampered",
  revoked: "status-revoked",
  rejected: "status-rejected",
  pending: "status-pending",
  unknown: "status-pending",
  "haps only": "status-pending",
};

export function statusIcon(word: string): SVGElement {
  const key = iconKey(word);
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = PATHS[key] ?? PATHS.pending ?? "";
  return svg;
}

export function statusChip(word: string): HTMLElement {
  const chip = document.createElement("p");
  chip.className = `status-chip ${CLASS_FOR[word.toLowerCase()] ?? "status-pending"}`;
  chip.append(statusIcon(word), document.createTextNode(word));
  return chip;
}

function iconKey(word: string): string {
  const name = word.toLowerCase();
  if (name === "verified" || name === "valid") return "valid";
  if (name === "invalid" || name === "tampered") return "tampered";
  if (name === "revoked") return "revoked";
  if (name === "rejected") return "rejected";
  return "pending";
}
