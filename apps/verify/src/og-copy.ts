export const OG_CARDS = {
  valid: {
    title: "Valid · GatePass Decision Record",
    description: "Valid. The signature matches. This authority still stands. No account. Not a certification.",
    word: "VALID",
    lines: ["SIGNATURE MATCHES", "AUTHORITY STANDS"],
    accent: "#10B981",
  },
  tampered: {
    title: "Tampered · GatePass Decision Record",
    description: "Tampered. The signature does not match. Facts are withheld. No account. Not a certification.",
    word: "TAMPERED",
    lines: ["SIGNATURE DOES NOT MATCH", "FACTS WITHHELD"],
    accent: "#F43F5E",
  },
  revoked: {
    title: "Revoked · GatePass Decision Record",
    description: "Revoked. The signature matches. This authority no longer stands. No account. Not a certification.",
    word: "REVOKED",
    lines: ["SIGNATURE MATCHES", "AUTHORITY NO LONGER STANDS"],
    accent: "#F59E0B",
  },
  rejected: {
    title: "Rejected · GatePass Decision Record",
    description: "Rejected. The requester and the approver are the same party. No account. Not a certification.",
    word: "REJECTED",
    lines: ["REQUESTER AND APPROVER MATCH", "NOT AN APPROVAL"],
    accent: "#F43F5E",
  },
  record: {
    title: "GatePass · Check a Decision Record",
    description: "Check a Decision Record. Valid, Tampered, Revoked, or Rejected. No account. Not a certification.",
    word: "DECISION RECORD",
    lines: ["VALID, TAMPERED, REVOKED, REJECTED", "NOT A CERTIFICATION"],
    accent: "#38BDF8",
  },
} as const;

export type OgSlug = keyof typeof OG_CARDS;

export function verdictSlugFromWord(word: string): OgSlug | null {
  if (word === "Valid" || word === "Verified") return "valid";
  if (word === "Tampered" || word === "Invalid") return "tampered";
  if (word === "Revoked") return "revoked";
  if (word === "Rejected") return "rejected";
  return null;
}
