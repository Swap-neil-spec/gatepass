import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { verifyDecisionRecord } from "@gatepass/kit";
import { payloadFromHash } from "../../../apps/verify/src/share.ts";
import { createProxyGate } from "../src/gate.ts";
import { beginApproval, explain, finishApproval, verdictOf } from "../../../examples/quickstarts/gate-call.ts";

const ROOT = dirname(dirname(dirname(dirname(fileURLToPath(import.meta.url)))));
const NOW = "2026-11-09T16:00:00.000Z";
const ARGS = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };

test("begin then finish signs the exact arguments and a changed amount does not", () => {
  const gate = createProxyGate({ sample: true, listen: false, clock: () => NOW });
  const waiting = beginApproval(gate, "issue_refund", ARGS, NOW);
  assert.equal(waiting.status, "challenge");
  assert.equal(waiting.forwardArgs, null);
  assert.doesNotMatch(waiting.message, /sha256:[0-9a-f]{64}/);

  const changed = finishApproval(gate, "issue_refund", { ...ARGS, amount: "99.00" }, NOW, "approve");
  assert.equal(changed.reason, "args_mismatch");
  assert.equal(changed.forwardArgs, null);

  const denied = finishApproval(gate, "issue_refund", { ...ARGS, orderRef: "ORD-1002" }, NOW, "deny");
  assert.equal(denied.status, "denied");
  assert.equal(denied.forwardArgs, null);

  const approved = finishApproval(gate, "issue_refund", ARGS, NOW, "approve");
  assert.equal(approved.status, "approved");
  assert.deepEqual(approved.forwardArgs, ARGS);
  assert.match(explain(approved), /https:\/\/verify\.usegatepass\.com\/#gp=/);
  const payload = payloadFromHash(new URL(approved.verifyUrl ?? "").hash);
  assert.equal(verifyDecisionRecord(JSON.parse(payload ?? "null")).ok, true);
  assert.equal(verdictOf(approved.record), "Valid");
  const tampered = { ...(approved.record ?? {}), result: "recorded" };
  assert.equal(verdictOf(tampered), "Tampered");
  assert.equal(gate.hold(tampered, NOW).ok, false);
  assert.equal(gate.hold(approved.record, "2026-11-09T16:01:00.000Z").ok, true);
});

test("quickstart examples typecheck and the CrewAI file parses", () => {
  const typed = spawnSync("npx", ["tsc", "-p", "examples/quickstarts/tsconfig.json", "--pretty", "false"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(typed.status, 0, `${typed.stdout}\n${typed.stderr}`);
  const python = spawnSync("python3", ["-c", "import ast, pathlib; ast.parse(pathlib.Path('examples/quickstarts/crewai_hook.py').read_text())"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(python.status, 0, python.stderr);

  const openai = readFileSync(join(ROOT, "docs/quickstarts/openai-agents.md"), "utf8");
  assert.match(openai, /needsApproval: true/);
  assert.match(openai, /state\.approve/);
  assert.match(openai, /not installed/);
  const lang = readFileSync(join(ROOT, "docs/quickstarts/langgraph.md"), "utf8");
  assert.match(lang, /interrupt\(/);
  assert.match(lang, /humanInTheLoopMiddleware/);
  assert.match(lang, /not installed/);
  const ai = readFileSync(join(ROOT, "docs/quickstarts/vercel-ai-sdk.md"), "utf8");
  assert.match(ai, /toolApproval/);
  assert.match(ai, /needsApproval/);
  assert.match(ai, /not installed/);
  const crew = readFileSync(join(ROOT, "docs/quickstarts/crewai.md"), "utf8");
  assert.match(crew, /PRE_TOOL_CALL/);
  assert.match(crew, /HookAborted/);
  assert.match(crew, /human_input/);
  assert.match(crew, /not installed/);
});
