import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyDecisionRecord, type DecisionRecordDoc } from "@gatepass/kit";
import { dispatch } from "../src/server.js";
import { createDemoSession } from "../src/session.js";
import { AUTHORIZATION_CONTEXT_KEY, AUTHORIZATION_META_KEY, decisionFromText, exactArgsHash } from "../src/sep2643.js";

const CLOSE = { caseRef: "ACAT-1182", clearingConfirmed: true };

function caps(input: { form?: boolean; empty?: boolean; contextId?: string }): Record<string, unknown> {
  const client: Record<string, unknown> = {};
  if (input.empty) client.elicitation = {};
  else if (input.form) client.elicitation = { form: {} };
  const meta: Record<string, unknown> = { "io.modelcontextprotocol/clientCapabilities": client };
  if (input.contextId) meta[AUTHORIZATION_CONTEXT_KEY] = input.contextId;
  return { _meta: meta };
}

async function call(gateway: ReturnType<typeof createDemoSession>, args: Record<string, unknown>, extra: Record<string, unknown>) {
  const response = await dispatch(
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "consent_close", arguments: args, ...extra } },
    gateway,
  );
  assert.ok(response);
  assert.equal(response.error, undefined);
  return response.result as Record<string, unknown>;
}

function textOf(result: Record<string, unknown>): string {
  const content = result.content as Array<{ text: string }>;
  return content[0]?.text ?? "";
}

function envelopeOf(result: Record<string, unknown>): Record<string, unknown> {
  const meta = result._meta as Record<string, unknown>;
  return meta[AUTHORIZATION_META_KEY] as Record<string, unknown>;
}

function recordOf(text: string): DecisionRecordDoc {
  const doc = decisionFromText(text);
  assert.ok(doc);
  assert.equal(verifyDecisionRecord(doc).ok, true);
  return doc;
}

test("consent_close returns a form elicitation and accept writes an exact-arg decision", async () => {
  const gateway = createDemoSession();
  const denied = await call(gateway, CLOSE, caps({ form: true }));
  assert.equal(denied.resultType, "input_required");
  const envelope = envelopeOf(denied);
  assert.equal(envelope.remediation, "available");
  assert.equal(envelope.remediationHints, undefined);
  const requests = denied.inputRequests as Record<string, { method: string; params: { mode: string; message: string; requestedSchema: { required: string[] } } }>;
  assert.equal(requests.gatepass_consent?.method, "elicitation/create");
  assert.equal(requests.gatepass_consent?.params.mode, "form");
  assert.deepEqual(requests.gatepass_consent?.params.requestedSchema.required, ["confirm"]);
  assert.match(requests.gatepass_consent?.params.message ?? "", /ACAT-1182/);
  const contextId = envelope.authorizationContextId as string;

  const unconfirmed = await call(
    gateway,
    { ...CLOSE, presence: "webauthn_local" },
    {
      ...caps({ form: true, contextId }),
      requestState: denied.requestState,
      inputResponses: { gatepass_consent: { action: "accept", content: { confirm: false } } },
    },
  );
  assert.equal(unconfirmed.resultType, "input_required");

  const approved = await call(
    gateway,
    { ...CLOSE, presence: "webauthn_local" },
    {
      ...caps({ form: true, contextId }),
      requestState: denied.requestState,
      inputResponses: { gatepass_consent: { action: "accept", content: { confirm: true } } },
    },
  );
  assert.equal(approved.isError, false);
  assert.equal(approved._meta, undefined);
  const doc = recordOf(textOf(approved));
  assert.equal(doc.result, "would_have_closed");
  assert.equal(doc.argsHash, exactArgsHash(CLOSE));
  assert.equal(doc.tool, "close_transfer");
  assert.notEqual(doc.approverId, doc.agentId);
});

test("a drifted consent retry is rejected and a decline writes a signed refusal", async () => {
  const gateway = createDemoSession();
  const denied = await call(gateway, CLOSE, caps({ empty: true }));
  assert.equal(denied.resultType, "input_required");
  const contextId = envelopeOf(denied).authorizationContextId as string;
  const driftedArgs = { caseRef: "ACAT-1183", clearingConfirmed: true };
  const drifted = await call(
    gateway,
    { ...driftedArgs, presence: "webauthn_local" },
    {
      ...caps({ form: true, contextId }),
      requestState: denied.requestState,
      inputResponses: { gatepass_consent: { action: "accept", content: { confirm: true } } },
    },
  );
  assert.equal(drifted.isError, true);
  assert.equal(envelopeOf(drifted).remediation, "unavailable");
  assert.match(textOf(drifted), /arguments_changed/);
  const rejected = recordOf(textOf(drifted));
  assert.equal(rejected.result, "denied");
  assert.equal(rejected.argsHash, exactArgsHash(driftedArgs));

  const stillOpen = await call(gateway, CLOSE, caps({ form: true }));
  assert.equal(envelopeOf(stillOpen).authorizationContextId, contextId);

  const declined = await call(
    gateway,
    { ...CLOSE, presence: "webauthn_local" },
    {
      ...caps({ form: true, contextId }),
      requestState: denied.requestState,
      inputResponses: { gatepass_consent: { action: "decline" } },
    },
  );
  assert.equal(declined.isError, true);
  assert.match(textOf(declined), /Signed refusal/);
  assert.match(textOf(declined), /not invoked/);
  const refusal = recordOf(textOf(declined));
  assert.equal(refusal.result, "denied");
  assert.equal(refusal.argsHash, exactArgsHash(CLOSE));
  assert.equal(verifyDecisionRecord(refusal, { args: CLOSE }).ok, true);

  const late = await call(
    gateway,
    { ...CLOSE, presence: "webauthn_local" },
    {
      ...caps({ form: true, contextId }),
      requestState: denied.requestState,
      inputResponses: { gatepass_consent: { action: "accept", content: { confirm: true } } },
    },
  );
  assert.match(textOf(late), /permit_spent/);
});

test("consent_close stays undisclosed until the client declares form mode", async () => {
  const gateway = createDemoSession();
  const hidden = await call(gateway, CLOSE, caps({}));
  assert.equal(hidden.isError, true);
  assert.equal(envelopeOf(hidden).remediation, "undisclosed");
  assert.match(textOf(hidden), /elicitation\.form/);
});
