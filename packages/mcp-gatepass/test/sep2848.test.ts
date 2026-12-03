import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyDecisionRecord, type DecisionRecordDoc } from "@gatepass/kit";
import { dispatch } from "../src/server.js";
import { createDemoSession } from "../src/session.js";
import { AUTHORIZATION_META_KEY, decisionFromText, exactArgsHash, reviewerInvocations, settleReviewerTask } from "../src/sep2643.js";
import {
  DISPOSITION_KEY,
  JOINED_KEY,
  TOOL_APPROVAL_EXTENSION,
  outcomeEntries,
  verifyOutcomeEntry,
} from "../src/sep2848.js";

const STATUS = { caseRef: "ACAT-1182", template: "pending_at_clearing" };

function caps(tasks = true): Record<string, unknown> {
  return {
    _meta: {
      "io.modelcontextprotocol/clientCapabilities": tasks
        ? { extensions: { "io.modelcontextprotocol/tasks": {} } }
        : {},
    },
  };
}

async function call(gateway: ReturnType<typeof createDemoSession>, args: Record<string, unknown>) {
  const response = await dispatch(
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "send_status", arguments: args, ...caps(true) } },
    gateway,
  );
  assert.ok(response);
  assert.equal(response.error, undefined);
  return response.result as Record<string, unknown>;
}

async function poll(gateway: ReturnType<typeof createDemoSession>, taskId: string) {
  const response = await dispatch({ jsonrpc: "2.0", id: 6, method: "tasks/get", params: { taskId } }, gateway);
  assert.ok(response);
  return response.result as Record<string, unknown>;
}

function nestedOf(done: Record<string, unknown>): Record<string, unknown> {
  return done.result as Record<string, unknown>;
}

function textOf(result: Record<string, unknown>): string {
  const content = result.content as Array<{ text: string }>;
  return content[0]?.text ?? "";
}

function recordOf(text: string): DecisionRecordDoc {
  const doc = decisionFromText(text);
  assert.ok(doc);
  assert.equal(verifyDecisionRecord(doc).ok, true);
  return doc;
}

async function openTask(args: Record<string, unknown> = STATUS) {
  const gateway = createDemoSession();
  const denied = await call(gateway, args);
  assert.equal(denied.resultType, "task");
  assert.equal(denied.status, "working");
  const taskId = denied.taskId as string;
  return { gateway, denied, taskId };
}

test("initialize names the experimental approval extension beside the denial extension", async () => {
  const gateway = createDemoSession();
  const response = await dispatch({ jsonrpc: "2.0", id: 1, method: "initialize" }, gateway);
  const extensions = ((response?.result as { capabilities: { extensions: Record<string, unknown> } }).capabilities).extensions;
  assert.deepEqual(extensions[TOOL_APPROVAL_EXTENSION], {});
  assert.deepEqual(extensions["io.modelcontextprotocol/actionable-denials"], {});
  assert.deepEqual(extensions["io.modelcontextprotocol/structured-authorization-denials"], {});
});

test("a second matching call joins the task and a changed call does not", async () => {
  const gateway = createDemoSession();
  const first = await call(gateway, STATUS);
  assert.equal((first._meta as Record<string, unknown>)[JOINED_KEY], undefined);
  const second = await call(gateway, STATUS);
  assert.equal(second.taskId, first.taskId);
  assert.equal((second._meta as Record<string, unknown>)[JOINED_KEY], true);
  assert.match(String(second.statusMessage), /existing approval task/);
  const other = await call(gateway, { caseRef: "ACAT-1183", template: "pending_at_clearing" });
  assert.notEqual(other.taskId, first.taskId);
  assert.equal((other._meta as Record<string, unknown>)[JOINED_KEY], undefined);
});

test("server-side approval executes once and records approved-executed", async () => {
  const { gateway, taskId } = await openTask();
  const waiting = await poll(gateway, taskId);
  assert.equal(waiting.status, "working");
  assert.equal(reviewerInvocations(gateway, taskId), 0);
  assert.equal(await settleReviewerTask(gateway, taskId, "approve"), "settled");
  assert.equal(await settleReviewerTask(gateway, taskId, "approve"), "missing");
  assert.equal(reviewerInvocations(gateway, taskId), 1);
  const done = await poll(gateway, taskId);
  assert.equal(done.status, "completed");
  assert.equal(done._meta, undefined);
  const nested = nestedOf(done);
  assert.equal(nested.isError, false);
  const meta = nested._meta as Record<string, unknown>;
  assert.equal(meta[DISPOSITION_KEY], "approved-executed");
  assert.equal(meta[AUTHORIZATION_META_KEY], undefined);
  const doc = recordOf(textOf(nested));
  assert.equal(doc.result, "would_have_sent");
  assert.equal(doc.argsHash, exactArgsHash(STATUS));
  const outcome = outcomeEntries(gateway).at(-1);
  assert.equal(verifyOutcomeEntry(outcome).ok, true);
  assert.equal(outcome?.disposition, "approved-executed");
  assert.equal(outcome?.decisionRecordId, doc.id);
  assert.equal(outcome?.effect, "shadow");
  const tampered = { ...outcome, effect: "did-not-occur" };
  assert.equal(verifyOutcomeEntry(tampered).ok, false);
});

test("a reviewer refusal is denied-not-executed and does not invoke the tool", async () => {
  const { gateway, taskId } = await openTask();
  assert.equal(await settleReviewerTask(gateway, taskId, "deny"), "settled");
  assert.equal(reviewerInvocations(gateway, taskId), 0);
  const nested = nestedOf(await poll(gateway, taskId));
  assert.equal(nested.isError, true);
  const meta = nested._meta as Record<string, unknown>;
  assert.equal(meta[DISPOSITION_KEY], "denied-not-executed");
  const envelope = meta[AUTHORIZATION_META_KEY] as Record<string, unknown>;
  assert.equal(envelope.remediation, "unavailable");
  assert.match(textOf(nested), /not approved/);
  assert.match(textOf(nested), /not invoked/);
  const doc = recordOf(textOf(nested));
  assert.equal(doc.result, "denied");
  const outcome = outcomeEntries(gateway).at(-1);
  assert.equal(outcome?.effect, "did-not-occur");
  assert.equal(verifyOutcomeEntry(outcome).ok, true);
});

test("execution-error, outcome-unknown, and approved-not-executed stay distinct", async () => {
  const failed = await openTask();
  assert.equal(await settleReviewerTask(failed.gateway, failed.taskId, "approve", "execution-error"), "settled");
  assert.equal(await settleReviewerTask(failed.gateway, failed.taskId, "approve", "execution-error"), "missing");
  const failedNested = nestedOf(await poll(failed.gateway, failed.taskId));
  assert.equal((failedNested._meta as Record<string, unknown>)[DISPOSITION_KEY], "execution-error");
  assert.equal((failedNested._meta as Record<string, unknown>)[AUTHORIZATION_META_KEY], undefined);
  assert.match(textOf(failedNested), /Do not repeat this call automatically/);
  assert.equal(decisionFromText(textOf(failedNested)), null);
  assert.equal(reviewerInvocations(failed.gateway, failed.taskId), 1);
  assert.equal(outcomeEntries(failed.gateway).at(-1)?.effect, "unknown");

  const unknown = await openTask();
  assert.equal(await settleReviewerTask(unknown.gateway, unknown.taskId, "approve", "outcome-unknown"), "settled");
  assert.equal(await settleReviewerTask(unknown.gateway, unknown.taskId, "approve"), "missing");
  const unknownNested = nestedOf(await poll(unknown.gateway, unknown.taskId));
  assert.equal((unknownNested._meta as Record<string, unknown>)[DISPOSITION_KEY], "outcome-unknown");
  assert.equal((unknownNested._meta as Record<string, unknown>)[AUTHORIZATION_META_KEY], undefined);
  assert.match(textOf(unknownNested), /The tool may already have run\. Its effects may still occur after this result\./);
  assert.equal(decisionFromText(textOf(unknownNested)), null);
  assert.equal(unknown.gateway.decisionDocs().some((doc) => doc.result === "would_have_sent"), false);
  assert.equal(reviewerInvocations(unknown.gateway, unknown.taskId), 1);

  const idle = await openTask();
  assert.equal(await settleReviewerTask(idle.gateway, idle.taskId, "approve", "approved-not-executed"), "settled");
  const idleNested = nestedOf(await poll(idle.gateway, idle.taskId));
  assert.equal((idleNested._meta as Record<string, unknown>)[DISPOSITION_KEY], "approved-not-executed");
  assert.match(textOf(idleNested), /never started/);
  assert.equal(reviewerInvocations(idle.gateway, idle.taskId), 0);
  assert.equal(outcomeEntries(idle.gateway).at(-1)?.effect, "did-not-occur");
  assert.equal(verifyOutcomeEntry(outcomeEntries(idle.gateway).at(-1)).ok, true);
});

test("revoking the agent before approval re-evaluates to denied-not-executed", async () => {
  const { gateway, taskId } = await openTask();
  gateway.revokeAgent("drafter-02", "2026-10-28T18:02:14.000Z");
  assert.equal(await settleReviewerTask(gateway, taskId, "approve"), "settled");
  assert.equal(reviewerInvocations(gateway, taskId), 0);
  const nested = nestedOf(await poll(gateway, taskId));
  assert.equal((nested._meta as Record<string, unknown>)[DISPOSITION_KEY], "denied-not-executed");
  const doc = recordOf(textOf(nested));
  assert.equal(doc.result, "denied");
  assert.match(textOf(nested), /agent_revoked/);
});
