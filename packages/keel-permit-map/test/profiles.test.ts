import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../src/cli.js";
import { COMPARATOR_PROFILE } from "../src/lineage.js";
import {
  HAMR_PROFILE,
  HULEA_PROFILE,
  NELSON_PROFILE,
  compareProfiles,
  type CompareOptions,
  type ProfileVerdict,
} from "../src/profiles.js";
import { buildChainFixtures, buildDepthChain, type DraftView, type ViewedPermit } from "./chain-fixtures.js";

function load(name: string): ViewedPermit {
  return JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8")) as ViewedPermit;
}

function profile(verdicts: ProfileVerdict[], name: string): ProfileVerdict {
  const found = verdicts.find((item) => item.profile === name);
  if (!found) throw new Error(name);
  return found;
}

function verdicts(
  child: unknown,
  parent: unknown,
  ancestors: unknown[] = [],
  options: CompareOptions = {},
): Record<string, ProfileVerdict> {
  const rows = compareProfiles(child, parent, ancestors, options);
  assert.deepEqual(
    rows.map((item) => item.profile),
    [COMPARATOR_PROFILE, HULEA_PROFILE, NELSON_PROFILE, HAMR_PROFILE],
  );
  for (const row of rows) {
    assert.equal(row.experimental, true);
    assert.equal(row.signatures_checked, false);
  }
  return {
    playbook: profile(rows, COMPARATOR_PROFILE),
    hulea: profile(rows, HULEA_PROFILE),
    nelson: profile(rows, NELSON_PROFILE),
    hamr: profile(rows, HAMR_PROFILE),
  };
}

function withView(permit: ViewedPermit, draft: DraftView): ViewedPermit {
  const current = permit.decision_details.gatepass_local_draft_view ?? {};
  return {
    ...permit,
    decision_details: {
      ...permit.decision_details,
      gatepass_local_draft_view: { ...current, ...draft },
    },
  };
}

test("committed chain fixtures match the builder", () => {
  const built = buildChainFixtures();
  for (const [name, permit] of Object.entries(built)) {
    assert.deepEqual(load(name), permit);
  }
});

test("an equal-scope child is attenuated for hulea-01 and rejected by nelson-11", () => {
  const rows = verdicts(load("child-equal-scope.json"), load("equal-parent.json"));
  assert.equal(rows.playbook.attenuated, true);
  assert.deepEqual(rows.playbook.errors, []);
  assert.equal(rows.hulea.attenuated, true);
  assert.deepEqual(rows.hulea.errors, []);
  assert.equal(rows.nelson.attenuated, false);
  assert.deepEqual(rows.nelson.errors, ["not_strictly_narrower"]);
});

test("a lower amount with the same tools is attenuated for hulea-01 and not a narrower nelson-11 scope", () => {
  const rows = verdicts(load("child-amount-narrower.json"), load("equal-parent.json"));
  assert.equal(rows.playbook.attenuated, true);
  assert.equal(rows.hulea.attenuated, true);
  assert.equal(rows.nelson.attenuated, false);
  assert.deepEqual(rows.nelson.errors, ["not_strictly_narrower"]);
});

test("existing wider fixtures disagree where nelson-11 only counts operation resource keys", () => {
  const parent = load("playbook-mandate.json");
  const exact = verdicts(load("child-exact.json"), parent);
  assert.equal(exact.playbook.attenuated, true);
  assert.deepEqual(exact.hulea.errors, ["depth_exceeded", "not_attenuated", "local.constraint_missing"]);
  assert.equal(exact.nelson.attenuated, true);

  const amount = verdicts(load("child-amount-wider.json"), parent);
  assert.deepEqual(amount.playbook.errors, ["amount_wider"]);
  assert.deepEqual(amount.hulea.errors, ["depth_exceeded", "not_attenuated", "local.constraint_wider"]);
  assert.equal(amount.nelson.attenuated, true);

  const destination = verdicts(load("child-destination-wider.json"), parent);
  assert.deepEqual(destination.playbook.errors, ["destination_wider"]);
  assert.deepEqual(destination.hulea.errors, [
    "depth_exceeded",
    "not_attenuated",
    "local.locations_wider",
    "local.constraint_missing",
  ]);
  assert.equal(destination.nelson.attenuated, true);

  const tool = verdicts(load("child-tool-wider.json"), parent);
  assert.deepEqual(tool.playbook.errors, ["tool_wider"]);
  assert.equal(tool.hulea.attenuated, false);
  assert.deepEqual(tool.nelson.errors, ["not_subset"]);
});

test("omitted max_depth uses the hulea-01 default of 0 and blocks sub-delegation", () => {
  const rows = verdicts(load("child-same-cap.json"), load("playbook-mandate.json"));
  assert.equal(rows.playbook.attenuated, true);
  assert.deepEqual(rows.hulea.errors, ["depth_exceeded"]);
  assert.equal(rows.nelson.attenuated, true);
});

test("a dropped deniedActions entry fails nelson-11 and is invisible to hulea-01", () => {
  const rows = verdicts(load("denial-child.json"), load("denial-parent.json"));
  assert.equal(rows.playbook.attenuated, true);
  assert.equal(rows.hulea.attenuated, true);
  assert.deepEqual(rows.nelson.errors, ["denied_action_dropped"]);
});

test("a narrowed three-level chain passes every profile when depths are explicit and nobody is revoked", () => {
  const rows = verdicts(load("chain-leaf.json"), load("chain-sub-active.json"), [load("chain-root.json")]);
  assert.equal(rows.playbook.attenuated, true);
  assert.equal(rows.hulea.attenuated, true);
  assert.equal(rows.nelson.attenuated, true);
});

test("a revoked middle ancestor fails the draft walks and the immediate-parent comparator", () => {
  const rows = verdicts(load("chain-leaf.json"), load("chain-sub-revoked.json"), [load("chain-root.json")]);
  assert.deepEqual(rows.playbook.errors, ["parent_revoked"]);
  assert.deepEqual(rows.hulea.errors, ["revoked"]);
  assert.deepEqual(rows.nelson.errors, ["ANCESTOR_REVOKED"]);
});

test("a revoked root with an active middle ancestor fails only the profiles that walk the chain", () => {
  const rows = verdicts(load("chain-leaf.json"), load("chain-sub-active.json"), [load("chain-root-revoked.json")]);
  assert.equal(rows.playbook.attenuated, true);
  assert.deepEqual(rows.hulea.errors, ["revoked"]);
  assert.deepEqual(rows.nelson.errors, ["ANCESTOR_REVOKED"]);
});

test("a second hop past max_depth 1 fails hulea-01 while nelson-11 still accepts depth 2", () => {
  const root = withView(load("chain-root.json"), { max_depth: 1 });
  const sub = withView(load("chain-sub-active.json"), { max_depth: 0 });
  const leaf = load("chain-leaf.json");
  const rows = verdicts(leaf, sub, [root]);
  assert.equal(rows.playbook.attenuated, true);
  assert.deepEqual(rows.hulea.errors, ["depth_exceeded"]);
  assert.equal(rows.nelson.attenuated, true);
});

test("nelson-11 denies walked depth >= the default maximum of 3", () => {
  const chain = buildDepthChain();
  const rows = verdicts(chain.leaf, chain.sub2, [chain.sub, chain.root]);
  assert.equal(rows.playbook.attenuated, true);
  assert.equal(rows.hulea.attenuated, true);
  assert.deepEqual(rows.nelson.errors, ["CHAIN_DEPTH_EXCEEDED"]);
});

test("a missing middle ancestor fails closed for both draft walks", () => {
  const rows = verdicts(load("chain-leaf.json"), load("chain-root.json"));
  assert.ok(rows.playbook.errors.includes("parent_binding"));
  assert.deepEqual(rows.hulea.errors, ["chain_broken"]);
  assert.deepEqual(rows.nelson.errors, ["ancestor_unresolved"]);
});

test("hulea-01 table 2 predicates accept equal or stricter children and reject wider ones", () => {
  const parent = load("equal-parent.json");
  const child = load("child-same-cap.json");
  const base = verdicts(child, parent);
  assert.equal(base.hulea.attenuated, true);
  assert.equal(base.nelson.attenuated, true);

  const eqParent = withView(parent, {
    constraints: [{ pred: "eq", ptr: "/currency", value: "USD" }],
  });
  assert.equal(verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "eq", ptr: "/currency", value: "USD" }] }), eqParent).hulea.attenuated, true);
  assert.deepEqual(
    verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "eq", ptr: "/currency", value: "EUR" }] }), eqParent).hulea.errors,
    ["not_attenuated", "local.constraint_wider"],
  );
  assert.deepEqual(
    verdicts(withView(child, { max_depth: 0 }), eqParent).hulea.errors,
    ["not_attenuated", "local.constraint_missing"],
  );

  const inParent = withView(parent, {
    constraints: [{ pred: "in", ptr: "/rail", value: ["ach", "wire"] }],
  });
  assert.equal(
    verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "in", ptr: "/rail", value: ["ach"] }] }), inParent).hulea.attenuated,
    true,
  );
  assert.equal(
    verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "eq", ptr: "/rail", value: "wire" }] }), inParent).hulea.attenuated,
    true,
  );
  assert.deepEqual(
    verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "in", ptr: "/rail", value: ["ach", "sepa"] }] }), inParent).hulea.errors,
    ["not_attenuated", "local.constraint_wider"],
  );

  const minParent = withView(parent, { constraints: [{ pred: "min", ptr: "/floor", value: "10" }] });
  assert.equal(verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "min", ptr: "/floor", value: "20" }] }), minParent).hulea.attenuated, true);
  assert.deepEqual(
    verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "min", ptr: "/floor", value: "9" }] }), minParent).hulea.errors,
    ["not_attenuated", "local.constraint_wider"],
  );

  const windowParent = withView(parent, { constraints: [{ pred: "window", value: { nbf: 100, exp: 500 } }] });
  assert.equal(
    verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "window", value: { nbf: 200, exp: 400 } }] }), windowParent).hulea.attenuated,
    true,
  );
  assert.equal(
    verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "window", value: { nbf: 100, exp: 500 } }] }), windowParent).hulea.attenuated,
    true,
  );
  assert.deepEqual(
    verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "window", value: { nbf: 50, exp: 500 } }] }), windowParent).hulea.errors,
    ["not_attenuated", "local.constraint_wider"],
  );

  const cosignParent = withView(parent, { constraints: [{ pred: "cosign_above", ptr: "/amount", value: "1000" }] });
  assert.equal(
    verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "cosign_above", ptr: "/amount", value: "500" }] }), cosignParent).hulea.attenuated,
    true,
  );
  assert.deepEqual(
    verdicts(withView(child, { max_depth: 0, constraints: [{ pred: "cosign_above", ptr: "/amount", value: "1001" }] }), cosignParent).hulea.errors,
    ["not_attenuated", "local.constraint_wider"],
  );

  const sumParent = withView(parent, {
    constraints: [{ pred: "sum_max", ptr: "/amount", value: "25000", period: 86400, budget: "bd_daily" }],
  });
  assert.equal(
    verdicts(
      withView(child, {
        max_depth: 0,
        constraints: [{ pred: "sum_max", ptr: "/amount", value: "100", period: 172800, budget: "bd_daily" }],
      }),
      sumParent,
    ).hulea.attenuated,
    true,
  );
  assert.deepEqual(
    verdicts(
      withView(child, {
        max_depth: 0,
        constraints: [{ pred: "sum_max", ptr: "/amount", value: "25001", period: 86400, budget: "bd_daily" }],
      }),
      sumParent,
    ).hulea.errors,
    ["not_attenuated", "local.constraint_wider"],
  );
  assert.deepEqual(
    verdicts(
      withView(child, {
        max_depth: 0,
        constraints: [{ pred: "sum_max", ptr: "/amount", value: "25000", period: 86399, budget: "bd_daily" }],
      }),
      sumParent,
    ).hulea.errors,
    ["not_attenuated", "local.constraint_wider"],
  );
  assert.deepEqual(
    verdicts(
      withView(child, {
        max_depth: 0,
        constraints: [{ pred: "sum_max", ptr: "/amount", value: "25000", period: 86400, budget: "other" }],
      }),
      sumParent,
    ).hulea.errors,
    ["not_attenuated", "local.constraint_wider"],
  );

  const decimalChild = withView(child, { max_depth: 0, constraints: [{ pred: "max", ptr: "/amount", value: "25000.0" }] });
  assert.equal(verdicts(decimalChild, parent).hulea.attenuated, true);

  const unsupported = withView(parent, { constraints: [{ pred: "matches", ptr: "/note", value: "x" }] });
  assert.deepEqual(verdicts(withView(child, { max_depth: 0 }), unsupported).hulea.errors, [
    "not_attenuated",
    "local.predicate_unsupported",
  ]);
  assert.equal(verdicts(withView(child, { max_depth: 0 }), unsupported).nelson.attenuated, true);
});

test("a nelson-11 time window and a hulea-01 window constraint are separate fields", () => {
  const parent = withView(load("equal-parent.json"), {
    time_window: { start: "2026-10-28T00:00:00.000Z", end: "2026-10-29T00:00:00.000Z" },
  });
  const child = withView(load("child-same-cap.json"), {
    max_depth: 0,
    time_window: { start: "2026-10-28T00:00:00.000Z", end: "2026-10-30T00:00:00.000Z" },
  });
  const wider = verdicts(child, parent);
  assert.equal(wider.playbook.attenuated, true);
  assert.equal(wider.hulea.attenuated, true);
  assert.deepEqual(wider.nelson.errors, ["window_wider"]);

  const paired = withView(child, {
    max_depth: 0,
    time_window: { start: "2026-10-28T00:00:00.000Z", end: "2026-10-29T00:00:00.000Z" },
    constraints: [{ pred: "window", value: { nbf: 100, exp: 200 } }],
  });
  const parentWindow = withView(parent, {
    constraints: [{ pred: "window", value: { nbf: 100, exp: 200 } }],
  });
  const same = verdicts(paired, parentWindow);
  assert.equal(same.hulea.attenuated, true);
  assert.equal(same.nelson.attenuated, true);

  const oneSided = verdicts(withView(load("child-same-cap.json"), { max_depth: 0 }), parent);
  assert.deepEqual(oneSided.nelson.errors, ["window_unpaired"]);
});

test("a bad local view is malformed and a duplicate id is not walked", () => {
  const parent = load("equal-parent.json");
  const child = withView(load("child-same-cap.json"), { max_depth: -1 });
  const bad = verdicts(child, parent);
  assert.deepEqual(bad.hulea.errors, ["malformed"]);
  assert.deepEqual(bad.nelson.errors, ["local.malformed"]);

  const duplicate = verdicts(load("child-same-cap.json"), parent, [parent]);
  assert.deepEqual(duplicate.hulea.errors, ["local.duplicate_id"]);
  assert.deepEqual(duplicate.nelson.errors, ["local.duplicate_id"]);
});

test("the CLI prints one verdict per profile, including a revoked middle ancestor", () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-keel-drafts-"));
  const leaf = join(dir, "leaf.json");
  const sub = join(dir, "sub.json");
  const root = join(dir, "root.json");
  writeFileSync(leaf, JSON.stringify(load("chain-leaf.json")));
  writeFileSync(sub, JSON.stringify(load("chain-sub-revoked.json")));
  writeFileSync(root, JSON.stringify(load("chain-root.json")));
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  let code = 1;
  try {
    code = run(["attenuate", leaf, "--parent", sub, "--ancestor", root]);
  } finally {
    process.stdout.write = write;
  }
  assert.equal(code, 0);
  assert.equal(
    lines.join(""),
    [
      "Experimental map to draft-munoz-scitt-permit-profile-01. Not an RFC.",
      "Experimental independent comparator for draft-hulea-wimse-agent-mandate-01, draft-nelson-agent-delegation-receipts-11, and draft-hamr-oauth-agent-delegation-04 semantics.",
      "gatepass.playbook-exact-arg.v1 attenuated false. parent_revoked",
      "gatepass.local.hulea-wimse-agent-mandate-01 attenuated false. revoked",
      "gatepass.local.nelson-agent-delegation-receipts-11 attenuated false. ANCESTOR_REVOKED",
      "gatepass.local.hamr-oauth-agent-delegation-04 attenuated true.",
      "",
    ].join("\n"),
  );
});

test("hamr-04 accepts an equal scope and a tighter amount that nelson-11 rejects", () => {
  const equal = verdicts(load("child-equal-scope.json"), load("equal-parent.json"));
  assert.equal(equal.hulea.attenuated, true);
  assert.deepEqual(equal.nelson.errors, ["not_strictly_narrower"]);
  assert.equal(equal.hamr.attenuated, true);

  const amount = verdicts(load("child-amount-narrower.json"), load("equal-parent.json"));
  assert.equal(amount.hulea.attenuated, true);
  assert.equal(amount.nelson.attenuated, false);
  assert.equal(amount.hamr.attenuated, true);
});

test("hamr-04 ignores a wider amount and a wider destination when the tool scope is a subset", () => {
  const parent = load("playbook-mandate.json");
  const amount = verdicts(load("child-amount-wider.json"), parent);
  assert.equal(amount.playbook.attenuated, false);
  assert.equal(amount.hulea.attenuated, false);
  assert.equal(amount.nelson.attenuated, true);
  assert.equal(amount.hamr.attenuated, true);

  const destination = verdicts(load("child-destination-wider.json"), parent);
  assert.equal(destination.playbook.attenuated, false);
  assert.equal(destination.hulea.attenuated, false);
  assert.equal(destination.nelson.attenuated, true);
  assert.equal(destination.hamr.attenuated, true);

  const tool = verdicts(load("child-tool-wider.json"), parent);
  assert.equal(tool.hamr.attenuated, false);
  assert.deepEqual(tool.hamr.errors, ["scope_wider"]);
});

test("a revoked ancestor fails hulea-01 and nelson-11 and is not a hamr-04 attenuation failure", () => {
  const rows = verdicts(load("chain-leaf.json"), load("chain-sub-revoked.json"), [load("chain-root.json")]);
  assert.equal(rows.playbook.attenuated, false);
  assert.deepEqual(rows.hulea.errors, ["revoked"]);
  assert.deepEqual(rows.nelson.errors, ["ANCESTOR_REVOKED"]);
  assert.equal(rows.hamr.attenuated, true);
});

test("hamr-04 floors, expiry, and link cap disagree with hulea-01 and nelson-11 on one chain shape", () => {
  const parent = withView(load("equal-parent.json"), {
    max_depth: 1,
    expires_at: 1_000,
    floors: { tenureMin: "P1Y", actionClass: "w", xBudget: 2, classSource: "declared" },
  });
  const childBase = withView(load("child-same-cap.json"), { max_depth: 0, expires_at: 1_000 });

  const loosened = verdicts(
    withView(childBase, { max_depth: 0, expires_at: 1_000, floors: { tenureMin: "P364D", actionClass: "w", xBudget: 2, classSource: "declared" } }),
    parent,
  );
  assert.equal(loosened.hulea.attenuated, true);
  assert.equal(loosened.nelson.attenuated, true);
  assert.deepEqual(loosened.hamr.errors, ["floor_loosened"]);

  const extended = verdicts(
    withView(childBase, { max_depth: 0, expires_at: 1_001, floors: { tenureMin: "P365D", actionClass: "w", xBudget: 2, classSource: "method" } }),
    parent,
  );
  assert.equal(extended.hulea.attenuated, true);
  assert.equal(extended.nelson.attenuated, true);
  assert.deepEqual(extended.hamr.errors, ["expiry_extended"]);

  const raised = verdicts(
    withView(load("child-equal-scope.json"), {
      max_depth: 0,
      expires_at: 1_000,
      floors: { tenureMin: "P365D", actionClass: "x", xBudget: 2, classSource: "declared" },
    }),
    parent,
  );
  assert.equal(raised.hulea.attenuated, true);
  assert.deepEqual(raised.nelson.errors, ["not_strictly_narrower"]);
  assert.deepEqual(raised.hamr.errors, ["action_class_raised"]);

  const omitted = verdicts(
    withView(childBase, { max_depth: 0, expires_at: 1_000, floors: { tenureMin: "P2Y", actionClass: "r" } }),
    parent,
  );
  assert.equal(omitted.nelson.attenuated, true);
  assert.ok(omitted.hamr.errors.includes("floor_omitted"));
  assert.equal(omitted.hamr.errors.includes("action_class_raised"), false);

  const tighter = verdicts(
    withView(childBase, {
      max_depth: 0,
      expires_at: 900,
      floors: { tenureMin: "P366D", actionClass: "r", xBudget: 1, classSource: "method", subjectClass: "machine" },
    }),
    parent,
  );
  assert.equal(tighter.hulea.attenuated, true);
  assert.equal(tighter.nelson.attenuated, true);
  assert.equal(tighter.hamr.attenuated, true);

  const year = verdicts(
    withView(childBase, {
      max_depth: 0,
      expires_at: 1_000,
      floors: { tenureMin: "P365D", actionClass: "w", xBudget: 2, classSource: "declared" },
    }),
    parent,
  );
  assert.equal(year.hamr.attenuated, true);

  const prefix = verdicts(
    withView(load("child-same-cap.json"), { max_depth: 0, scope: ["draft"] }),
    withView(load("equal-parent.json"), { scope: ["draft_status"] }),
  );
  assert.deepEqual(prefix.hamr.errors, ["scope_wider"]);
});

test("hamr-04 link cap is counted in links and is applied before other content errors", () => {
  const chain = buildDepthChain();
  const open = verdicts(chain.leaf, chain.sub2, [chain.sub, chain.root]);
  assert.equal(open.hulea.attenuated, true);
  assert.deepEqual(open.nelson.errors, ["CHAIN_DEPTH_EXCEEDED"]);
  assert.equal(open.hamr.attenuated, true);

  const capped = verdicts(chain.leaf, chain.sub2, [chain.sub, chain.root], {});
  const leaf = withView(chain.leaf, { max_chain_links: 4 });
  const atLimit = verdicts(leaf, chain.sub2, [chain.sub, chain.root]);
  assert.equal(atLimit.hulea.attenuated, true);
  assert.equal(atLimit.nelson.attenuated, false);
  assert.equal(atLimit.hamr.attenuated, true);

  const over = withView(chain.leaf, { max_chain_links: 3, floors: { simType: "voice" } });
  const tooDeep = verdicts(over, chain.sub2, [chain.sub, chain.root]);
  assert.deepEqual(tooDeep.hamr.errors, ["chain_depth_exceeded"]);
  assert.equal(capped.hulea.attenuated, true);
});

test("hamr-04 duration grammar, unknown axes, missing expiry, and verifier-held counts", () => {
  const parent = withView(load("equal-parent.json"), {
    max_depth: 1,
    expires_at: 500,
    floors: { credentialAgeMin: "P30D", ageMin: 18, rBudget: 3 },
  });
  const child = withView(load("child-same-cap.json"), {
    max_depth: 0,
    expires_at: 500,
    floors: { credentialAgeMin: "P1M", ageMin: 18, rBudget: 3 },
  });
  assert.deepEqual(verdicts(child, parent).hamr.errors, ["floor_invalid"]);

  const unknown = verdicts(
    withView(load("child-same-cap.json"), { max_depth: 0, floors: { simType: "voice" } }),
    withView(load("equal-parent.json"), { floors: { simType: "voice" } }),
  );
  assert.equal(unknown.hulea.attenuated, true);
  assert.deepEqual(unknown.hamr.errors, ["unknown_axis"]);

  const half = verdicts(
    withView(load("child-same-cap.json"), { max_depth: 0 }),
    withView(load("equal-parent.json"), { expires_at: 500 }),
  );
  assert.ok(half.hamr.errors.includes("expiry_missing"));

  const clock = verdicts(
    withView(load("child-same-cap.json"), {
      max_depth: 0,
      expires_at: 100,
      floors: { actionClass: "r", rBudget: 1 },
    }),
    withView(load("equal-parent.json"), { expires_at: 100, floors: { actionClass: "r", rBudget: 2 } }),
    [],
    { now: 100 },
  );
  assert.equal(clock.hamr.attenuated, true);

  const passed = verdicts(
    withView(load("child-same-cap.json"), { max_depth: 0, expires_at: 100, floors: { actionClass: "r", rBudget: 1 } }),
    withView(load("equal-parent.json"), { expires_at: 100, floors: { actionClass: "r", rBudget: 2 } }),
    [],
    { now: 101 },
  );
  assert.deepEqual(passed.hamr.errors, ["expired"]);

  const spent = verdicts(
    withView(load("child-same-cap.json"), { max_depth: 0, floors: { actionClass: "x", xBudget: 2, wBudget: 0 } }),
    withView(load("equal-parent.json"), { floors: { actionClass: "x", xBudget: 2, wBudget: 0 } }),
    [],
    { hamrRequest: { actionClass: "x", spent: { x: 2 } } },
  );
  assert.equal(spent.hulea.attenuated, true);
  assert.deepEqual(spent.hamr.errors, ["budget_exhausted"]);

  const classOver = verdicts(
    withView(load("child-same-cap.json"), { max_depth: 0, floors: { actionClass: "r" } }),
    withView(load("equal-parent.json"), { floors: { actionClass: "w" } }),
    [],
    { hamrRequest: { actionClass: "w" } },
  );
  assert.deepEqual(classOver.hamr.errors, ["request_class_exceeds"]);

  const subject = verdicts(
    withView(load("child-same-cap.json"), { max_depth: 0, floors: { subjectClass: "machine" } }),
    withView(load("equal-parent.json"), { floors: { subjectClass: "interactive" } }),
  );
  assert.deepEqual(subject.hamr.errors, ["floor_not_equal"]);

  const source = verdicts(
    withView(load("child-same-cap.json"), { max_depth: 0, floors: { classSource: "declared" } }),
    withView(load("equal-parent.json"), { floors: { classSource: "method" } }),
  );
  assert.deepEqual(source.hamr.errors, ["class_source_loosened"]);

  const raisedBudget = verdicts(
    withView(load("child-same-cap.json"), { max_depth: 0, floors: { wBudget: 4 } }),
    withView(load("equal-parent.json"), { floors: { wBudget: 3 } }),
  );
  assert.deepEqual(raisedBudget.hamr.errors, ["budget_raised"]);
});
