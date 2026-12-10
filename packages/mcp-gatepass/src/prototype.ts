/**
 * Local prototype runner for draft elicitation consent and draft SEP-2848.
 * Demo keys only. Nothing is sent to a counterparty.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { DecisionRecordDoc, Gateway } from "@gatepass/kit";
import { dispatch } from "./server.js";
import { createDemoSession } from "./session.js";
import {
  AUTHORIZATION_CONTEXT_KEY,
  AUTHORIZATION_META_KEY,
  decisionFromText,
  reviewerInvocations,
  settleReviewerTask,
  useDemoIds,
  useRandomIds,
  type ReviewerFault,
} from "./sep2643.js";
import { DISPOSITION_KEY, JOINED_KEY, outcomeEntries, verifyOutcomeEntry, type Disposition } from "./sep2848.js";

function sample(name: string): Record<string, unknown> {
  const file = new URL(`../prototype/samples/${name}`, import.meta.url);
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
}

function formMeta(contextId?: string): Record<string, unknown> {
  const meta: Record<string, unknown> = {
    "io.modelcontextprotocol/clientCapabilities": { elicitation: { form: {} } },
  };
  if (contextId) meta[AUTHORIZATION_CONTEXT_KEY] = contextId;
  return { _meta: meta };
}

function taskMeta(): Record<string, unknown> {
  return {
    _meta: {
      "io.modelcontextprotocol/clientCapabilities": {
        extensions: { "io.modelcontextprotocol/tasks": {} },
      },
    },
  };
}

async function tool(gateway: Gateway, name: string, args: Record<string, unknown>, extra: Record<string, unknown>) {
  const response = await dispatch(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, ...extra } },
    gateway,
  );
  if (!response || response.error) throw new Error("tools/call failed");
  return response.result as Record<string, unknown>;
}

function textOf(result: Record<string, unknown>): string {
  const content = result.content as Array<{ text: string }> | undefined;
  return content?.[0]?.text ?? "";
}

function envelopeOf(result: Record<string, unknown>): Record<string, unknown> {
  const meta = result._meta as Record<string, unknown>;
  return (meta?.[AUTHORIZATION_META_KEY] ?? {}) as Record<string, unknown>;
}

function fileIn(dir: string, name: string): string {
  return `${dir.replace(/\/+$/, "")}/${name}`;
}

function capture(dir: string, name: string, doc: DecisionRecordDoc, args: Record<string, unknown>): { code: number; output: string; recordPath: string; argsPath: string } {
  mkdirSync(dir, { recursive: true });
  const recordPath = fileIn(dir, `${name}.json`);
  const argsPath = fileIn(dir, `${name}.args.json`);
  writeFileSync(recordPath, `${JSON.stringify(doc, null, 2)}\n`);
  writeFileSync(argsPath, `${JSON.stringify(args, null, 2)}\n`);
  const cli = fileURLToPath(new URL("../../cli/src/main.ts", import.meta.url));
  const result = spawnSync(process.execPath, ["--import", "tsx", cli, "verify", recordPath, "--args", argsPath], {
    encoding: "utf8",
  });
  const output = [result.stdout, result.stderr, result.error?.message].filter((part) => part && part.length > 0).join("\n").trim();
  return { code: result.status ?? 1, output, recordPath, argsPath };
}

function verdict(captured: { code: number; output: string }): string {
  const result = /Result ([a-z_]+)/.exec(captured.output)?.[1] ?? "missing";
  if (captured.code !== 0) return `verify fail ${captured.output}`;
  return `verify ok result ${result}`;
}

export async function runPrototype(outDir: string): Promise<{ report: string; log: string }> {
  useDemoIds();
  const log: string[] = [];
  const report: string[] = [];
  try {
    mkdirSync(outDir, { recursive: true });
    log.push("Prototype setup: demo session, demo keys, sample arguments, no network.");
    const close = sample("consent-close.json");
    const drifted = sample("consent-drift.json");
    const declinedArgs = sample("consent-decline.json");
    const status = sample("send-status.json");

    const gateway = createDemoSession();
    const asked = await tool(gateway, "consent_close", close, formMeta());
    const requests = asked.inputRequests as Record<string, { params: { mode: string } }>;
    if (asked.resultType !== "input_required" || requests.gatepass_consent?.params.mode !== "form") {
      throw new Error("consent_close did not return a form elicitation");
    }
    report.push("consent form mode form");
    log.push("consent_close returned input_required with elicitation/create mode form.");
    const contextId = envelopeOf(asked).authorizationContextId as string;
    const requestState = asked.requestState;

    const driftedResult = await tool(gateway, "consent_close", { ...drifted, presence: "webauthn_local" }, {
      ...formMeta(contextId),
      requestState,
      inputResponses: { gatepass_consent: { action: "accept", content: { confirm: true } } },
    });
    const driftedDoc = decisionFromText(textOf(driftedResult));
    if (!driftedDoc) throw new Error("drift did not write a decision record");
    const driftedVerify = capture(outDir, "drift", driftedDoc, drifted);
    log.push(`$ gatepass verify ${driftedVerify.recordPath} --args ${driftedVerify.argsPath}`);
    log.push(driftedVerify.output);
    report.push(`drift rejected ${verdict(driftedVerify)}`);

    const accepted = await tool(gateway, "consent_close", { ...close, presence: "webauthn_local" }, {
      ...formMeta(contextId),
      requestState,
      inputResponses: { gatepass_consent: { action: "accept", content: { confirm: true } } },
    });
    const acceptedDoc = decisionFromText(textOf(accepted));
    if (!acceptedDoc) throw new Error("accept did not write a decision record");
    const acceptedVerify = capture(outDir, "accept", acceptedDoc, close);
    log.push(`$ gatepass verify ${acceptedVerify.recordPath} --args ${acceptedVerify.argsPath}`);
    log.push(acceptedVerify.output);
    report.push(`accept ${verdict(acceptedVerify)}`);

    const declineAsk = await tool(gateway, "consent_close", declinedArgs, formMeta());
    const declineContext = envelopeOf(declineAsk).authorizationContextId as string;
    const declined = await tool(gateway, "consent_close", { ...declinedArgs, presence: "webauthn_local" }, {
      ...formMeta(declineContext),
      requestState: declineAsk.requestState,
      inputResponses: { gatepass_consent: { action: "decline" } },
    });
    const refusal = decisionFromText(textOf(declined));
    if (!refusal) throw new Error("decline did not write a signed refusal");
    const refusalVerify = capture(outDir, "decline", refusal, declinedArgs);
    log.push(`$ gatepass verify ${refusalVerify.recordPath} --args ${refusalVerify.argsPath}`);
    log.push(refusalVerify.output);
    report.push(`decline signed refusal ${verdict(refusalVerify)}`);

    const taskGateway = createDemoSession();
    const task = await tool(taskGateway, "send_status", status, taskMeta());
    if (task.resultType !== "task" || task.status !== "working") throw new Error("send_status did not return a working task");
    report.push("task working");
    log.push(`send_status returned task ${String(task.taskId)} with status working. The tool has not run.`);
    const joined = await tool(taskGateway, "send_status", status, taskMeta());
    if (joined.taskId !== task.taskId || (joined._meta as Record<string, unknown>)[JOINED_KEY] !== true) {
      throw new Error("matching call did not join the task");
    }
    report.push("join same task");

    const taskId = task.taskId as string;
    if ((await settleReviewerTask(taskGateway, taskId, "approve")) !== "settled") throw new Error("approval did not settle");
    const approvedPoll = await dispatch({ jsonrpc: "2.0", id: 2, method: "tasks/get", params: { taskId } }, taskGateway);
    const approvedNested = (approvedPoll?.result as { result: Record<string, unknown> }).result;
    const approvedDoc = decisionFromText(textOf(approvedNested));
    if (!approvedDoc) throw new Error("approval did not write a decision record");
    const approvedVerify = capture(outDir, "approve", approvedDoc, status);
    log.push(`$ gatepass verify ${approvedVerify.recordPath} --args ${approvedVerify.argsPath}`);
    log.push(approvedVerify.output);
    const again = await settleReviewerTask(taskGateway, taskId, "approve");
    report.push(
      `approve disposition ${String((approvedNested._meta as Record<string, unknown>)[DISPOSITION_KEY])} ${verdict(approvedVerify)} invocations ${reviewerInvocations(taskGateway, taskId)}`,
    );
    report.push(`approve again ${again} invocations ${reviewerInvocations(taskGateway, taskId)}`);

    await recordFault(outDir, log, report, "deny", status, "deny");
    await recordFault(outDir, log, report, "execution-error", status, "approve", "execution-error");
    await recordFault(outDir, log, report, "outcome-unknown", status, "approve", "outcome-unknown");
    await recordFault(outDir, log, report, "approved-not-executed", status, "approve", "approved-not-executed");

    const revokedGateway = createDemoSession();
    const revokedTask = await tool(revokedGateway, "send_status", status, taskMeta());
    revokedGateway.revokeAgent("drafter-02", "2026-10-28T18:02:14.000Z");
    const revokedId = revokedTask.taskId as string;
    await settleReviewerTask(revokedGateway, revokedId, "approve");
    const revokedPoll = await dispatch({ jsonrpc: "2.0", id: 3, method: "tasks/get", params: { taskId: revokedId } }, revokedGateway);
    const revokedNested = (revokedPoll?.result as { result: Record<string, unknown> }).result;
    const revokedDoc = decisionFromText(textOf(revokedNested));
    if (!revokedDoc) throw new Error("revocation did not write a decision record");
    const revokedVerify = capture(outDir, "revoked", revokedDoc, status);
    log.push(`$ gatepass verify ${revokedVerify.recordPath} --args ${revokedVerify.argsPath}`);
    log.push(revokedVerify.output);
    report.push(
      `revoked disposition ${String((revokedNested._meta as Record<string, unknown>)[DISPOSITION_KEY])} ${verdict(revokedVerify)} invocations ${reviewerInvocations(revokedGateway, revokedId)}`,
    );

    log.push("Outcome entries are signed disposition notes. They are not Decision Records. gatepass verify checks the Decision Records above.");
    return { report: `${report.join("\n")}\n`, log: log.join("\n") };
  } finally {
    useRandomIds();
  }
}

async function recordFault(
  outDir: string,
  log: string[],
  report: string[],
  label: string,
  args: Record<string, unknown>,
  decision: "approve" | "deny",
  fault?: ReviewerFault,
): Promise<void> {
  const gateway = createDemoSession();
  const opened = await tool(gateway, "send_status", args, taskMeta());
  const taskId = opened.taskId as string;
  await settleReviewerTask(gateway, taskId, decision, fault);
  const polled = await dispatch({ jsonrpc: "2.0", id: 4, method: "tasks/get", params: { taskId } }, gateway);
  const nested = (polled?.result as { result: Record<string, unknown> }).result;
  const disposition = String((nested._meta as Record<string, unknown>)[DISPOSITION_KEY]) as Disposition;
  const outcome = outcomeEntries(gateway).at(-1);
  if (!outcome || !verifyOutcomeEntry(outcome).ok) throw new Error(`${label} outcome entry did not verify`);
  writeFileSync(fileIn(outDir, `${label}.outcome.json`), `${JSON.stringify(outcome, null, 2)}\n`);
  const doc = decisionFromText(textOf(nested));
  if (doc) {
    const checked = capture(outDir, label, doc, args);
    log.push(`$ gatepass verify ${checked.recordPath} --args ${checked.argsPath}`);
    log.push(checked.output);
    report.push(
      `${label} disposition ${disposition} ${verdict(checked)} invocations ${reviewerInvocations(gateway, taskId)}`,
    );
    return;
  }
  log.push(`${label} has no Decision Record. Outcome signature ok. Effect ${outcome.effect}.`);
  report.push(
    `${label} disposition ${disposition} effect ${outcome.effect} decision none invocations ${reviewerInvocations(gateway, taskId)}`,
  );
}
