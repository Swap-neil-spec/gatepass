import assert from "node:assert/strict";
import test from "node:test";
import { canonical } from "@gatepass/kit";
import { actionHash } from "../src/action.js";
import { jcs } from "../src/jcs.js";

test("RFC 8785 example canonicalizes numbers, strings, and key order", () => {
  const value = {
    numbers: [333333333.33333329, 1e30, 4.5, 0.002, 1e-27],
    string: "€$\u000f\nA'B\"\\\"/",
    literals: [null, true, false],
  };
  const expected =
    '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\"/"}';
  assert.equal(jcs(value), expected);
});

test("object key order does not change the action hash", () => {
  const left = actionHash({
    firmId: "sample-bd",
    agentId: "agent-1",
    permitId: "permit-1",
    tool: "send_wire",
    args: { amount: "250.00", currency: "USD", payee: "Synthetic Vendor" },
  });
  const right = actionHash({
    firmId: "sample-bd",
    agentId: "agent-1",
    permitId: "permit-1",
    tool: "send_wire",
    args: { payee: "Synthetic Vendor", currency: "USD", amount: "250.00" },
  });
  assert.equal(left, right);
  assert.equal(left.startsWith("sha256:"), true);
});

test("JCS matches the kit canonical form for an action preimage", () => {
  const preimage = {
    v: 1,
    firmId: "sample-bd",
    agentId: "agent-1",
    permitId: "permit-1",
    tool: "send_wire",
    args: { amount: "250.00", currency: "USD" },
  };
  assert.equal(jcs(preimage), canonical(preimage));
});

test("non-finite numbers, lone surrogates, and prototype keys are rejected", () => {
  assert.throws(() => jcs({ n: Number.NaN }), /non_finite/);
  assert.throws(() => jcs("\uD800"), /lone_surrogate/);
  assert.throws(() => jcs({ ["__proto__"]: { admin: true } }), /bad_key/);
});
