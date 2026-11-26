import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { verifyDecisionRecord, type DecisionRecordDoc } from "@gatepass/kit";
import { dispatch } from "../src/server.js";
import { createDemoSession } from "../src/session.js";
import {
  APPROVAL_URL,
  AUTHORIZATION_CONTEXT_KEY,
  AUTHORIZATION_META_KEY,
  EXACT_DETAIL_TYPE,
  SEP2643_COMMIT,
  decisionFromText,
  exactArgsHash,
  settleReviewerTask,
} from "../src/sep2643.js";

const CLOSE = { caseRef: "ACAT-1182", clearingConfirmed: true };
const STATUS = { caseRef: "ACAT-1182", template: "pending_at_clearing" };
const NOTE = { caseRef: "ACAT-1182", body: "still at the prior firm" };

function caps(input: { url?: boolean; tasks?: boolean; contextId?: string }): Record<string, unknown> {
  const client: Record<string, unknown> = {};
  if (input.url) client.elicitation = { url: {} };
  if (input.tasks) client.extensions = { "io.modelcontextprotocol/tasks": {} };
  const meta: Record<string, unknown> = {
    "io.modelcontextprotocol/clientCapabilities": client,
  };
  if (input.contextId) meta[AUTHORIZATION_CONTEXT_KEY] = input.contextId;
  return { _meta: meta };
}

async function toolCall(
  gateway: ReturnType<typeof createDemoSession>,
  name: string,
  args: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  return dispatch(
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name, arguments: args, ...extra },
    },
    gateway,
  );
}

function resultOf(response: Record<string, unknown> | null): Record<string, unknown> {
  assert.ok(response);
  assert.equal(response.error, undefined);
  const result = response.result as Record<string, unknown>;
  assert.ok(result);
  return result;
}

function envelopeOf(result: Record<string, unknown>): Record<string, unknown> {
  const meta = result._meta as Record<string, unknown>;
  const envelope = meta[AUTHORIZATION_META_KEY] as Record<string, unknown>;
  assert.equal(envelope.reason, "insufficient_authorization");
  return envelope;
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

test("initialize advertises the denial extension and tasks", async () => {
  const gateway = createDemoSession();
  const response = await dispatch({ jsonrpc: "2.0", id: 1, method: "initialize" }, gateway);
  const result = resultOf(response);
  const extensions = (result.capabilities as { extensions: Record<string, unknown> }).extensions;
  assert.deepEqual(extensions["io.modelcontextprotocol/structured-authorization-denials"], {});
  assert.deepEqual(extensions["io.modelcontextprotocol/tasks"], {});
});

test("the doc names the same SEP-2643 commit as the adapter", () => {
  const doc = readFileSync(new URL("../../../docs/MCP_SEP2643.md", import.meta.url), "utf8");
  assert.match(doc, new RegExp(SEP2643_COMMIT));
  assert.match(doc, /experimental/i);
  assert.match(doc, /draft/i);
  assert.doesNotMatch(doc, /compliant/);
  assert.doesNotMatch(doc, /SEP-2643 standard/);
});

test("an attended close returns a url hint and the approval records the same arguments", async () => {
  const gateway = createDemoSession();
  const denied = resultOf(await toolCall(gateway, "close_case", CLOSE, caps({ url: true })));
  assert.equal(denied.resultType, "input_required");
  const envelope = envelopeOf(denied);
  assert.equal(envelope.remediation, "available");
  assert.deepEqual(envelope.remediationHints, [{ type: "url" }]);
  const requests = denied.inputRequests as Record<string, { params: { mode: string; url: string } }>;
  assert.equal(requests.gatepass_approval?.params.mode, "url");
  assert.equal(requests.gatepass_approval?.params.url, APPROVAL_URL);
  const contextId = envelope.authorizationContextId as string;
  assert.match(contextId, /^authzctx_[0-9a-f]{16}$/);
  assert.equal(contextId.includes("close"), false);
  assert.equal(contextId.includes("ACAT"), false);

  const early = resultOf(
    await toolCall(gateway, "close_case", { ...CLOSE, gatepassDecision: "approve", presence: "webauthn_local" }, caps({ url: true })),
  );
  assert.equal(early.resultType, "input_required");
  assert.equal(envelopeOf(early).authorizationContextId, contextId);

  const approved = resultOf(
    await toolCall(
      gateway,
      "close_case",
      { ...CLOSE, presence: "webauthn_local" },
      {
        ...caps({ url: true, contextId }),
        requestState: denied.requestState,
        inputResponses: { gatepass_approval: { action: "accept" } },
      },
    ),
  );
  assert.equal(approved.isError, false);
  assert.equal(approved._meta, undefined);
  const doc = recordOf(textOf(approved));
  assert.equal(doc.argsHash, exactArgsHash(CLOSE));
  assert.equal(doc.result, "would_have_closed");
  assert.notEqual(doc.approverId, doc.agentId);

  const spent = resultOf(
    await toolCall(
      gateway,
      "close_case",
      { ...CLOSE, presence: "webauthn_local" },
      {
        ...caps({ url: true, contextId }),
        requestState: denied.requestState,
        inputResponses: { gatepass_approval: { action: "accept" } },
      },
    ),
  );
  assert.equal(spent.isError, true);
  assert.equal(envelopeOf(spent).remediation, "unavailable");
  assert.equal(envelopeOf(spent).remediationHints, undefined);
  assert.match(textOf(spent), /permit_spent/);
});

test("argument drift on the correlated retry is rejected and does not spend the permit", async () => {
  const gateway = createDemoSession();
  const denied = resultOf(await toolCall(gateway, "close_case", CLOSE, caps({ url: true })));
  const contextId = envelopeOf(denied).authorizationContextId as string;
  const driftedArgs = { caseRef: "ACAT-1183", clearingConfirmed: true };
  const drifted = resultOf(
    await toolCall(
      gateway,
      "close_case",
      { ...driftedArgs, presence: "webauthn_local" },
      {
        ...caps({ url: true, contextId }),
        requestState: denied.requestState,
        inputResponses: { gatepass_approval: { action: "accept" } },
      },
    ),
  );
  assert.equal(drifted.isError, true);
  assert.equal(envelopeOf(drifted).remediation, "unavailable");
  assert.match(textOf(drifted), /arguments_changed/);
  const rejected = recordOf(textOf(drifted));
  assert.equal(rejected.result, "denied");
  assert.equal(rejected.argsHash, exactArgsHash(driftedArgs));
  assert.notEqual(rejected.argsHash, exactArgsHash(CLOSE));

  const approved = resultOf(
    await toolCall(
      gateway,
      "close_case",
      { ...CLOSE, presence: "webauthn_local" },
      {
        ...caps({ url: true, contextId }),
        requestState: denied.requestState,
        inputResponses: { gatepass_approval: { action: "accept" } },
      },
    ),
  );
  const doc = recordOf(textOf(approved));
  assert.equal(doc.argsHash, exactArgsHash(CLOSE));
  assert.equal(doc.result, "would_have_closed");
});

test("a reviewer route returns a task, repeats the envelope, and the out-of-band approval records the arguments", async () => {
  const gateway = createDemoSession();
  const hidden = resultOf(await toolCall(gateway, "send_status", STATUS, caps({})));
  assert.equal(hidden.isError, true);
  assert.equal(envelopeOf(hidden).remediation, "undisclosed");
  assert.equal(envelopeOf(hidden).remediationHints, undefined);
  assert.match(textOf(hidden), /reviewer/);

  const denied = resultOf(await toolCall(gateway, "send_status", STATUS, caps({ tasks: true })));
  assert.equal(denied.resultType, "task");
  assert.equal(denied.status, "working");
  const envelope = envelopeOf(denied);
  assert.equal(envelope.remediation, "available");
  assert.deepEqual(envelope.remediationHints, [{ type: "task" }]);
  const taskId = denied.taskId as string;
  assert.match(taskId, /^task_/);

  const polled = resultOf(
    await dispatch({ jsonrpc: "2.0", id: 5, method: "tasks/get", params: { taskId } }, gateway),
  );
  assert.equal(polled.status, "working");
  assert.equal(envelopeOf(polled).authorizationContextId, envelope.authorizationContextId);
  assert.deepEqual(envelopeOf(polled).remediationHints, [{ type: "task" }]);

  const same = resultOf(
    await toolCall(gateway, "send_status", { ...STATUS, gatepassDecision: "approve", presence: "webauthn_local" }, caps({ tasks: true })),
  );
  assert.equal(same.resultType, "task");
  assert.equal(same.taskId, taskId);

  assert.equal(await settleReviewerTask(gateway, taskId, "approve"), "settled");
  const done = resultOf(await dispatch({ jsonrpc: "2.0", id: 6, method: "tasks/get", params: { taskId } }, gateway));
  assert.equal(done.status, "completed");
  const nested = done.result as Record<string, unknown>;
  assert.equal(nested.isError, false);
  const doc = recordOf(textOf(nested));
  assert.equal(doc.argsHash, exactArgsHash(STATUS));
  assert.equal(doc.result, "would_have_sent");
  assert.equal(await settleReviewerTask(gateway, taskId, "approve"), "missing");
});

test("a reviewer refusal completes the task with an unavailable denial", async () => {
  const gateway = createDemoSession();
  const denied = resultOf(await toolCall(gateway, "send_status", STATUS, caps({ tasks: true })));
  const taskId = denied.taskId as string;
  assert.equal(await settleReviewerTask(gateway, taskId, "deny"), "settled");
  const done = resultOf(await dispatch({ jsonrpc: "2.0", id: 8, method: "tasks/get", params: { taskId } }, gateway));
  const nested = done.result as Record<string, unknown>;
  assert.equal(nested.isError, true);
  const envelope = envelopeOf(nested);
  assert.equal(envelope.remediation, "unavailable");
  assert.equal(envelope.remediationHints, undefined);
  assert.match(textOf(nested), /not approved/);
});

test("a single-use call returns authorization_remediation without a reference, and drift is rejected", async () => {
  const gateway = createDemoSession();
  const denied = resultOf(await toolCall(gateway, "send_client_message", NOTE, caps({})));
  assert.equal(denied.isError, true);
  const envelope = envelopeOf(denied);
  assert.equal(envelope.remediation, "available");
  const hints = envelope.remediationHints as Array<Record<string, unknown>>;
  assert.equal(hints.length, 1);
  const hint = hints[0] ?? {};
  assert.deepEqual(Object.keys(hint).sort(), ["authorization_details", "type"]);
  assert.equal(hint.type, "authorization_remediation");
  assert.equal(Object.hasOwn(hint, "authorization_reference"), false);
  const details = hint.authorization_details as Array<Record<string, unknown>>;
  assert.equal(details[0]?.type, EXACT_DETAIL_TYPE);
  assert.deepEqual(details[0]?.arguments, NOTE);
  assert.equal(details[0]?.args_hash, exactArgsHash(NOTE));
  const contextId = envelope.authorizationContextId as string;

  const ignored = resultOf(
    await toolCall(
      gateway,
      "send_client_message",
      { ...NOTE, gatepassDecision: "approve", presence: "webauthn_local" },
      caps({ contextId: "authzctx_not_a_real_handle" }),
    ),
  );
  assert.equal(ignored.isError, true);
  assert.notEqual(envelopeOf(ignored).authorizationContextId, "authzctx_not_a_real_handle");
  assert.match(textOf(ignored), /single-use permit/);

  const drifted = resultOf(
    await toolCall(
      gateway,
      "send_client_message",
      { ...NOTE, body: "a different note", gatepassDecision: "approve", presence: "webauthn_local" },
      caps({ contextId }),
    ),
  );
  assert.equal(drifted.isError, true);
  assert.equal(envelopeOf(drifted).remediation, "unavailable");
  const rejected = recordOf(textOf(drifted));
  assert.notEqual(rejected.argsHash, exactArgsHash(NOTE));
  assert.equal(rejected.result, "denied");

  const approved = resultOf(
    await toolCall(
      gateway,
      "send_client_message",
      { ...NOTE, gatepassDecision: "approve", presence: "webauthn_local" },
      caps({ contextId }),
    ),
  );
  const doc = recordOf(textOf(approved));
  assert.equal(doc.argsHash, exactArgsHash(NOTE));
  assert.equal(doc.result, "would_have_sent");
});

test("a client that did not declare elicitation.url gets undisclosed, and unattended is unavailable", async () => {
  const gateway = createDemoSession();
  const hidden = resultOf(await toolCall(gateway, "close_case", CLOSE, caps({})));
  assert.equal(hidden.isError, true);
  assert.equal(envelopeOf(hidden).remediation, "undisclosed");
  assert.equal(envelopeOf(hidden).remediationHints, undefined);
  assert.match(textOf(hidden), /elicitation.url/);

  const formOnly = resultOf(
    await toolCall(gateway, "close_case", CLOSE, {
      _meta: { "io.modelcontextprotocol/clientCapabilities": { elicitation: {} } },
    }),
  );
  assert.equal(envelopeOf(formOnly).remediation, "undisclosed");

  const alone = resultOf(await toolCall(gateway, "close_case", { ...CLOSE, unattended: true }, caps({ url: true })));
  assert.equal(alone.isError, true);
  assert.equal(envelopeOf(alone).remediation, "unavailable");
  assert.equal(envelopeOf(alone).remediationHints, undefined);
  assert.match(textOf(alone), /unattended_denied/);
});
