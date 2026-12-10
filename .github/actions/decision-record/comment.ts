import { readFileSync } from "node:fs";
import { verifyDecisionRecord, verifyPayload, type DecisionRecordDoc } from "@gatepass/kit";
import { shareUrl } from "../../../apps/verify/src/share.js";

const LOCAL_ORIGIN = "http://127.0.0.1:4173";

export interface CommentResult {
  word: "Valid" | "Tampered" | "Revoked" | "Rejected" | "Invalid";
  body: string;
  exitCode: number;
}

export function buildComment(recordText: string, options: { verifyOrigin?: string; recordPath?: string } = {}): CommentResult {
  const origin = options.verifyOrigin ?? LOCAL_ORIGIN;
  const path = options.recordPath ?? "record.json";
  let parsed: unknown;
  try {
    parsed = JSON.parse(recordText) as unknown;
  } catch {
    return finish("Invalid", "The file is not JSON. Facts withheld.", 1, recordText, origin, path);
  }
  if (isDecision(parsed)) {
    const check = verifyDecisionRecord(parsed);
    if (check.errors.includes("same_party")) {
      return finish(
        "Rejected",
        `${check.record?.id ?? "record"}. The requester and the approver are the same party. A matching signature does not make that approval valid.`,
        1,
        recordText,
        origin,
        path,
      );
    }
    if (!check.ok || !check.record) {
      return finish("Tampered", `${check.errors.join(", ") || "rejected"}. Facts withheld.`, 1, recordText, origin, path);
    }
    if (check.record.revokeStatus === "revoked" || check.record.result === "revoked") {
      return finish("Revoked", `${check.record.id}. The signature matches. This authority no longer stands.`, 1, recordText, origin, path);
    }
    return finish(
      "Valid",
      `${check.record.id}. Case ${check.record.caseRef}. Requester ${check.record.agentId}. Approver ${check.record.approverId ?? "standing policy"}.`,
      0,
      recordText,
      origin,
      path,
    );
  }
  const view = verifyPayload(parsed);
  if (view.tone === "rejected") {
    return finish("Tampered", `${view.errors.join(", ") || "rejected"}. Facts withheld.`, 1, recordText, origin, path);
  }
  const receipt = view.receipts.at(-1);
  if (receipt?.result === "revoked") {
    return finish("Revoked", `${receipt.id}. The signature matches. This authority no longer stands.`, 1, recordText, origin, path);
  }
  return finish("Valid", `${receipt?.id ?? "receipt"}. Case ${receipt?.caseRef ?? "unknown"}.`, 0, recordText, origin, path);
}

export async function maybePost(body: string, env: NodeJS.ProcessEnv = process.env): Promise<{ posted: boolean; reason: string }> {
  if (env.GATEPASS_POST_COMMENT !== "1") return { posted: false, reason: "posting is off" };
  const token = env.GITHUB_TOKEN;
  const repo = env.GITHUB_REPOSITORY;
  const pr = env.GATEPASS_PR_NUMBER;
  if (!token || !repo || !pr) return { posted: false, reason: "missing token or pull request number" };
  const response = await fetch(`https://api.github.com/repos/${repo}/issues/${pr}/comments`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ body }),
  });
  if (!response.ok) return { posted: false, reason: `github ${response.status}` };
  return { posted: true, reason: "posted" };
}

function finish(word: CommentResult["word"], detail: string, exitCode: number, recordText: string, origin: string, path: string): CommentResult {
  const link = shareUrl(origin, "/", recordText);
  const lines = [
    `Decision Record: ${word}`,
    detail,
    "",
    "Check it on a laptop. This origin is a placeholder until a host exists.",
    `\`${link}\``,
    "",
    "Or, from a checkout:",
    "```",
    `npm run gatepass -- verify ${path}`,
    "```",
    "",
    "Spec: docs/SPEC.md (experimental v0.1). Not an IETF standard. Not a certification.",
  ];
  return { word, body: lines.join("\n"), exitCode };
}

function isDecision(value: unknown): value is DecisionRecordDoc {
  return Boolean(value) && typeof value === "object" && (value as { kind?: string }).kind === "gatepass.decision";
}

async function main(): Promise<number> {
  const target = process.argv[2];
  if (!target) {
    process.stderr.write("Usage: comment.ts <record.json> | comment.ts -\n");
    return 2;
  }
  const text = target === "-" ? await readStdin() : readFileSync(target, "utf8");
  const comment = buildComment(text, {
    verifyOrigin: process.env.VERIFY_ORIGIN,
    recordPath: target === "-" ? "record.json" : target,
  });
  process.stdout.write(`${comment.body}\n`);
  const posted = await maybePost(comment.body);
  process.stderr.write(posted.posted ? "Posted.\n" : `Not posted. ${posted.reason}\n`);
  return comment.exitCode;
}

function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    process.stdin.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    process.stdin.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    process.stdin.on("error", reject);
  });
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("comment.ts") || entry.endsWith("comment.js")) {
  main().then((code) => {
    process.exit(code);
  });
}
