const NAMES = new Set([
  "opened",
  "verified_valid",
  "verified_tampered",
  "verified_revoked",
  "verified_rejected",
  "tamper_flip",
  "share_copy",
  "issue_cta",
  "signup_submit",
]);

export function track(name: string): void {
  if (!NAMES.has(name)) return;
  const body = JSON.stringify({ name });
  void fetch("/api/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {
    /* The check still works if the log is down. */
  });
}
