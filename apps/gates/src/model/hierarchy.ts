export interface StripCounts {
  tampered: number;
  widened: number;
  revoked: number;
  valid: number;
}

const ORDER = ["tampered", "widened", "revoked", "expired", "malformed", "valid"] as const;

export function worstVerdict(verdicts: readonly string[]): string {
  let chosen = verdicts[0] ?? "valid";
  let rank = rankOf(chosen);
  for (const verdict of verdicts) {
    const next = rankOf(verdict);
    if (next < rank) {
      rank = next;
      chosen = verdict;
    }
  }
  return chosen;
}

function rankOf(verdict: string): number {
  const index = ORDER.indexOf(verdict as (typeof ORDER)[number]);
  return index === -1 ? ORDER.length : index;
}

export function stripCounts(statuses: readonly string[]): StripCounts {
  return {
    tampered: statuses.filter((status) => status === "tampered").length,
    widened: statuses.filter((status) => status === "widened").length,
    revoked: statuses.filter((status) => status === "revoked").length,
    valid: statuses.filter((status) => status === "approved" || status === "valid").length,
  };
}

export function otherStatusLabels(pairs: readonly { status: string; label: string }[]): string[] {
  const primary = new Set(["tampered", "widened", "revoked", "approved", "valid"]);
  const counts = new Map<string, number>();
  for (const pair of pairs) {
    if (primary.has(pair.status)) continue;
    counts.set(pair.label, (counts.get(pair.label) ?? 0) + 1);
  }
  return [...counts.entries()].map(([label, count]) => `${count} ${label.toLowerCase()}`);
}
