import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { otherStatusLabels, stripCounts, worstVerdict } from "../src/model/hierarchy.js";
import { filterCommands, nextOption, paletteCommands } from "../src/palette.js";
import { formatRoute, parseRoute, sameRoute } from "../src/route.js";

describe("routes", () => {
  it("reads timeline, mandate, and verifier hashes", () => {
    assert.equal(parseRoute("").view, "start");
    assert.equal(parseRoute("#use/exports").usecase, "exports");
    assert.equal(formatRoute(parseRoute("#use/code")), "#use/code");
    assert.equal(parseRoute("#verifier").view, "verifier");
    assert.equal(parseRoute("#mandate/revoked").tree, "revoked");
    assert.equal(parseRoute("#mandate/nope").tree, "widened");
    const route = parseRoute("#timeline/widened%3Aabc");
    assert.equal(route.record, "widened:abc");
    assert.equal(formatRoute(route), "#timeline/widened%3Aabc");
    assert.equal(sameRoute(route, parseRoute(formatRoute(route))), true);
  });
});

describe("command palette", () => {
  it("filters verify, paste, and record commands", () => {
    const commands = paletteCommands([{ id: "widened:child", title: "payment.transfer", statusLabel: "Widened beyond mandate" }]);
    assert.equal(filterCommands(commands, "paste")[0]?.id, "paste");
    assert.equal(filterCommands(commands, "verify receipt")[0]?.id, "verify");
    assert.equal(filterCommands(commands, "payment.transfer").some((command) => command.id === "record:widened:child"), true);
    assert.equal(filterCommands(commands, "missing").length, 0);
    assert.equal(nextOption(0, "ArrowDown", 3), 1);
    assert.equal(nextOption(0, "ArrowUp", 3), 2);
    assert.equal(nextOption(1, "Home", 3), 0);
    assert.equal(nextOption(1, "End", 3), 2);
    assert.equal(nextOption(1, "Enter", 3), null);
  });
});

describe("verdict hierarchy", () => {
  it("ranks tampered above widened, revoked, and valid", () => {
    assert.equal(worstVerdict(["valid", "revoked", "widened", "tampered"]), "tampered");
    assert.equal(worstVerdict(["valid", "expired"]), "expired");
    assert.equal(worstVerdict(["valid", "valid"]), "valid");
    assert.deepEqual(stripCounts(["approved", "tampered", "widened", "revoked", "denied"]), {
      tampered: 1,
      widened: 1,
      revoked: 1,
      valid: 1,
    });
    assert.deepEqual(otherStatusLabels([{ status: "denied", label: "Denied" }, { status: "approved", label: "Valid" }]), ["1 denied"]);
  });
});
