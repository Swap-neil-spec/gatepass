export interface PaletteCommand {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  group: "Go" | "Verify" | "Records";
}

export interface RecordLink {
  id: string;
  title: string;
  statusLabel: string;
}

export function paletteCommands(records: readonly RecordLink[]): PaletteCommand[] {
  const base: PaletteCommand[] = [
    { id: "start", label: "Open start", hint: "", keywords: "home sample", group: "Go" },
    { id: "timeline", label: "Open timeline", hint: "", keywords: "gates home", group: "Go" },
    { id: "mandate", label: "Open permissions", hint: "", keywords: "permit parent child mandate", group: "Go" },
    { id: "use:payments", label: "Open payments and refunds", hint: "", keywords: "refund money", group: "Go" },
    { id: "use:treasury", label: "Open treasury and payouts", hint: "", keywords: "wire payout", group: "Go" },
    { id: "use:destructive", label: "Open destructive infrastructure", hint: "", keywords: "delete database deploy", group: "Go" },
    { id: "use:exports", label: "Open customer data exports", hint: "", keywords: "pii export", group: "Go" },
    { id: "use:code", label: "Open code and repository writes", hint: "", keywords: "git push file", group: "Go" },
    { id: "mandate:widened", label: "Open widened mandate", hint: "Widened beyond mandate", keywords: "wider child", group: "Go" },
    { id: "mandate:revoked", label: "Open revoked mandate", hint: "Revoked", keywords: "revocation parent", group: "Go" },
    { id: "verifier", label: "Open verifier", hint: "", keywords: "check receipt", group: "Go" },
    { id: "verify", label: "Verify receipt", hint: "", keywords: "check run", group: "Verify" },
    { id: "paste", label: "Paste a receipt and verify", hint: "", keywords: "clipboard", group: "Verify" },
    { id: "sample", label: "Check the sample flight log", hint: "", keywords: "flight recorder", group: "Verify" },
    { id: "theme", label: "Toggle theme", hint: "", keywords: "dark light", group: "Go" },
    { id: "copy-link", label: "Copy link to this view", hint: "", keywords: "url share", group: "Go" },
    { id: "approval", label: "Open approval page", hint: "", keywords: "human payee", group: "Go" },
    { id: "evidence", label: "Open evidence report", hint: "", keywords: "audit records", group: "Go" },
  ];
  const links = records.map((record) => ({
    id: `record:${record.id}`,
    label: `Open record ${record.title}`,
    hint: record.statusLabel,
    keywords: `${record.title} ${record.statusLabel} ${record.id}`,
    group: "Records" as const,
  }));
  return [...base, ...links];
}

export function filterCommands(commands: readonly PaletteCommand[], query: string): PaletteCommand[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...commands];
  return commands.filter((command) => {
    const haystack = `${command.label} ${command.hint} ${command.keywords} ${command.group}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function nextOption(index: number, key: string, count: number): number | null {
  if (count < 1) return null;
  if (key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowUp") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
