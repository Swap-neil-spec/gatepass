import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { canonical, digest, verifyDecisionRecord } from "@gatepass/kit";
import { sampleDecisionJson, sharedRevokedDecision } from "../../verify/src/sample.js";
import { payloadFromHash } from "../../verify/src/share.js";
import {
  EMPTY_LEDE,
  ISSUER_BLOCKED,
  STATUS_WORDS,
  THEME_DEFAULTS,
  THEME_IDS,
  THEME_NAME,
  canonicalShareUrl,
  chainFromRecord,
  defaultPrefs,
  effectiveMotion,
  graphFromCheck,
  graphFromPayload,
  graphViewUrl,
  loadPrefs,
  nodeBox,
  parsePrefs,
  placeGraph,
  prefsForTheme,
  proofAndRisk,
  serializePrefs,
  tamperedShell,
  themeFromView,
  wantsGraph,
  withTeachingTamper,
  type StatusWord,
} from "../src/mandate/model.js";
import { SAMPLE_IDS, ensureRegistry, sampleGraph } from "../src/mandate/samples.js";

ensureRegistry();

test("theme defaults and the stored shape", () => {
  assert.deepEqual(THEME_IDS, ["letter", "rail", "filmstrip"]);
  assert.equal(THEME_NAME.letter, "Sealed Letter");
  assert.equal(THEME_NAME.rail, "Circuit Rail");
  assert.equal(THEME_NAME.filmstrip, "Filmstrip Timeline");
  assert.deepEqual(defaultPrefs("apex"), { theme: "rail", layout: "flow-lr", density: "compact", surface: "ink", motion: "subtle" });
  assert.deepEqual(defaultPrefs("verify"), { theme: "letter", layout: "flow-lr", density: "comfortable", surface: "paper", motion: "subtle" });
  assert.deepEqual(prefsForTheme("filmstrip", "off"), { theme: "filmstrip", ...THEME_DEFAULTS.filmstrip, motion: "off" });
  const stored = serializePrefs(prefsForTheme("rail", "full"));
  assert.deepEqual(parsePrefs(stored), prefsForTheme("rail", "full"));
  assert.equal(parsePrefs('{"theme":"orbit","layout":"flow-lr","density":"compact","surface":"ink","motion":"off"}'), null);
  assert.equal(parsePrefs('{"theme":"ledger","layout":"flow-lr","density":"compact","surface":"paper","motion":"off"}'), null);
  assert.equal(parsePrefs('{"theme":"letter","layout":"tree","density":"comfortable","surface":"paper","motion":"off"}'), null);
  assert.equal(parsePrefs('{"theme":"radar","layout":"flow-lr","density":"compact","surface":"ink","motion":"subtle"}')?.theme, "rail");
  assert.equal(parsePrefs('{"theme":"film","layout":"flow-lr","density":"receipt","surface":"paper","motion":"off"}')?.theme, "filmstrip");
  const visit = loadPrefs({
    stored: serializePrefs({ theme: "letter", layout: "flow-tb", density: "receipt", surface: "paper", motion: "off" }),
    view: "rail",
    context: "apex",
  });
  assert.equal(visit.theme, "rail");
  assert.equal(visit.layout, "flow-lr");
  assert.equal(visit.motion, "off");
  const kept = loadPrefs({
    stored: serializePrefs({ theme: "rail", layout: "flow-tb", density: "receipt", surface: "paper", motion: "full" }),
    view: "rail",
    context: "verify",
  });
  assert.equal(kept.layout, "flow-tb");
  assert.equal(kept.density, "receipt");
});

test("view params add a graph without replacing the hash check", () => {
  assert.equal(wantsGraph(null), false);
  assert.equal(wantsGraph("orbit"), false);
  assert.equal(wantsGraph("ledger"), false);
  assert.equal(themeFromView("graph"), "graph");
  assert.equal(themeFromView("film"), "filmstrip");
  assert.equal(themeFromView("letter"), "letter");
  const payload = sampleGraph("acat").sharePayload;
  assert.ok(payload);
  const canonical = canonicalShareUrl("https://verify.usegatepass.com", "/", payload);
  assert.equal(canonical.includes("?"), false);
  assert.equal(canonical.startsWith("https://verify.usegatepass.com/#gp="), true);
  assert.equal(payloadFromHash(canonical.slice(canonical.indexOf("#"))), payload);
  const visual = graphViewUrl("https://verify.usegatepass.com", "/", "rail", payload);
  assert.match(visual, /\?view=rail#gp=/);
  assert.equal(payloadFromHash(visual.slice(visual.indexOf("#"))), payload);
  assert.equal(effectiveMotion("full", true), "subtle");
  assert.equal(effectiveMotion("off", true), "off");
  assert.equal(effectiveMotion("full", false), "full");
});

test("nodes are measured before they can be shown", () => {
  for (const density of ["comfortable", "compact", "receipt"] as const) {
    for (const kind of ["agent", "action", "approver", "record", "policy", "revoke"] as const) {
      const box = nodeBox(kind, density);
      assert.ok(box.w >= 140 && box.h >= 60);
    }
    const record = nodeBox("record", density);
    const agent = nodeBox("agent", density);
    if (density === "receipt") assert.ok(record.w > agent.w && record.h > agent.h);
  }
  const graph = sampleGraph("acat");
  for (const layout of ["flow-lr", "flow-tb", "radial-from-record"] as const) {
    const placed = placeGraph(graph, { layout, density: "comfortable" });
    assert.ok(placed.width > 0 && placed.height > 0);
    for (const node of placed.nodes) {
      assert.equal(node.visibility, "visible");
      assert.ok(node.w > 0 && node.h > 0);
      assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
    }
  }
  const flow = placeGraph(graph, { layout: "flow-lr", density: "compact" });
  const main = flow.nodes.filter((node) => node.node.lane === "main").sort((a, b) => a.node.order - b.node.order);
  for (let index = 1; index < main.length; index += 1) {
    const prev = main[index - 1];
    const next = main[index];
    assert.ok(prev && next && next.x > prev.x);
  }
  const down = placeGraph(graph, { layout: "flow-tb", density: "compact" });
  const column = down.nodes.filter((node) => node.node.lane === "main").sort((a, b) => a.node.order - b.node.order);
  for (let index = 1; index < column.length; index += 1) {
    const prev = column[index - 1];
    const next = column[index];
    assert.ok(prev && next && next.y > prev.y);
  }
  const radial = placeGraph(graph, { layout: "radial-from-record", density: "compact" });
  const focus = radial.nodes.find((node) => node.node.id === graph.focusId);
  assert.ok(focus);
  const cx = radial.width / 2;
  const cy = radial.height / 2;
  const focusDistance = Math.hypot(focus.x + focus.w / 2 - cx, focus.y + focus.h / 2 - cy);
  const leaf = radial.nodes.find((node) => node.node.id !== focus.node.id);
  assert.ok(leaf);
  const leafDistance = Math.hypot(leaf.x + leaf.w / 2 - cx, leaf.y + leaf.h / 2 - cy);
  assert.ok(focusDistance < leafDistance);
  const loading = placeGraph(
    { ...graph, id: "loading", nodes: graph.nodes.slice(0, 3), edges: [] },
    { layout: "flow-lr", density: "compact" },
  );
  assert.ok(loading.nodes.every((node) => node.visibility === "visible" && node.w > 0));
});

test("synthetic samples keep proof and risk, and the link still verifies", () => {
  for (const id of SAMPLE_IDS) {
    const graph = sampleGraph(id);
    assert.equal(graph.synthetic, true);
    assert.equal(graph.sharePayload?.includes("?"), false);
    const parsed = JSON.parse(graph.sharePayload ?? "null") as unknown;
    const check = verifyDecisionRecord(parsed);
    assert.equal(check.record?.synthetic, true);
    const glance = proofAndRisk(graph);
    assert.equal(glance.proof, true, id);
    assert.equal(glance.risk, true, id);
    for (const node of graph.nodes) {
      if (node.status) assert.ok(STATUS_WORDS.includes(node.status));
      assert.ok(["agent", "action", "approver", "record", "policy", "revoke"].includes(node.kind));
    }
    for (const edge of graph.edges) {
      assert.ok(graph.nodes.some((node) => node.id === edge.from));
      assert.ok(graph.nodes.some((node) => node.id === edge.to));
    }
    const text = [graph.title, graph.lede, graph.banner ?? "", ...graph.nodes.flatMap((node) => [node.title, node.subtitle, ...node.fields.map((field) => field.value)])].join("\n");
    assert.equal(text.includes("\u2014"), false, id);
    assert.equal(/\bdemo\b/i.test(text), false, id);
  }
  const acat = sampleGraph("acat");
  assert.equal(acat.sharePayload, sampleDecisionJson());
  const record = acat.nodes.find((node) => node.kind === "record");
  assert.equal(record?.status, "Valid");
  const args = acat.nodes.find((node) => node.kind === "action")?.fields.find((field) => field.label === "Exact args")?.value ?? "";
  assert.match(args, /ACAT-1182/);
  assert.match(args, /pending_at_clearing/);
  const actionHashField = acat.nodes.find((node) => node.kind === "action")?.fields.find((field) => field.label === "Args hash")?.value ?? "";
  const exact = JSON.parse(args) as { caseRef: string; template: string };
  assert.equal(digest(canonical(exact)), actionHashField);
  const taught = withTeachingTamper(acat, true);
  assert.equal(taught.sharePayload, acat.sharePayload);
  assert.equal(taught.nodes.find((node) => node.id === acat.tamperableId)?.status, "Tampered");
  assert.equal(taught.nodes.some((node) => node.fields.some((field) => field.label === "Exact args" && field.value.includes("ACAT-1182"))), false);
  assert.equal(taught.edges.some((edge) => edge.kind === "tampers" && edge.tone === "risk"), true);
  const drop = sampleGraph("drop");
  assert.equal(drop.state, "partial");
  assert.equal(drop.nodes.find((node) => node.kind === "record")?.status, "Valid");
  assert.equal(drop.edges.some((edge) => edge.kind === "rejects" && edge.tone === "risk"), true);
  assert.equal(verifyDecisionRecord(JSON.parse(drop.sharePayload ?? "null")).ok, true);
  const revoke = sampleGraph("revoke");
  const revokedNodes = revoke.nodes.filter((node) => node.kind === "record");
  assert.equal(revokedNodes.length, 2);
  assert.ok(revokedNodes.every((node) => node.status === "Revoked"));
  assert.equal(revoke.edges.filter((edge) => edge.kind === "revokes").length, 2);
  assert.equal(verifyDecisionRecord(JSON.parse(revoke.sharePayload ?? "null")).record?.revokeStatus, "revoked");
  assert.equal(revoke.sharePayload, JSON.stringify(sharedRevokedDecision()));
  const same = sampleGraph("same");
  assert.equal(same.nodes.find((node) => node.kind === "record")?.status, "Rejected");
  assert.equal(same.edges.some((edge) => edge.kind === "asks"), true);
  assert.equal(verifyDecisionRecord(JSON.parse(same.sharePayload ?? "null")).errors.includes("same_party"), true);
  const auditor = sampleGraph("auditor");
  assert.equal(auditor.nodes.filter((node) => node.kind === "record").length, 3);
  assert.equal(auditor.sharePayload, sampleDecisionJson());
});

test("a #gp= payload drives the same chain, and failures are not a blank graph", () => {
  const payload = sampleDecisionJson();
  const fromPayload = graphFromPayload(payload);
  assert.equal(fromPayload.nodes.find((node) => node.kind === "record")?.status, "Valid");
  assert.match(fromPayload.nodes.find((node) => node.kind === "action")?.fields.find((field) => field.label === "Exact args")?.value ?? "", /ACAT-1182/);
  const tampered = graphFromCheck(verifyDecisionRecord(JSON.parse(sampleGraph("acat").sharePayload ?? "{}")), { synthetic: false });
  assert.equal(tampered.nodes.find((node) => node.kind === "record")?.status, "Valid");
  const broken = tamperedShell(true);
  const placed = placeGraph(broken, { layout: "flow-lr", density: "comfortable" });
  assert.equal(broken.state, "error");
  assert.equal(broken.nodes[0]?.status, "Tampered");
  assert.equal(placed.nodes[0]?.visibility, "visible");
  assert.equal(placed.nodes[0]?.w && placed.nodes[0].w > 0, true);
  const unread = graphFromPayload("{");
  assert.equal(unread.state, "error");
  assert.equal(unread.nodes.length, 0);
  assert.match(unread.lede, /#gp=/);
  assert.equal(EMPTY_LEDE, "Paste a Decision Record or open a #gp= link.");
  assert.match(ISSUER_BLOCKED.body, /cannot mint/);
  assert.match(ISSUER_BLOCKED.body, /not connected/);
  const revoked = graphFromCheck(verifyDecisionRecord(sharedRevokedDecision()));
  assert.equal(revoked.nodes.find((node) => node.kind === "record")?.status, "Revoked");
  assert.equal(revoked.nodes.some((node) => node.kind === "revoke"), true);
});

test("mandate copy stays inside the chain vocabulary", () => {
  const dir = new URL("../src/mandate/", import.meta.url);
  const files = readdirSync(dir).filter((name) => name.endsWith(".ts") || name.endsWith(".css"));
  assert.ok(files.length >= 4);
  const blob = files.map((name) => readFileSync(new URL(name, dir), "utf8")).join("\n");
  assert.equal(blob.includes("\u2014"), false);
  assert.equal(/\bdemo\b/i.test(blob), false);
  assert.equal(/\borbit\b/i.test(blob), false);
  assert.equal(/\bledger\b/i.test(blob), false);
  assert.equal(/headcount/i.test(blob), false);
  assert.equal(/org chart/i.test(blob), false);
  assert.equal(/swimlane/i.test(blob), false);
  assert.match(blob, /mandate-badge", \["Public record"\]/);
  assert.equal(blob.toLowerCase().includes("synthetic sample"), false);
  assert.match(blob, /Fraunces/);
  assert.match(blob, /visibility/);
  const landing = readFileSync(new URL("../src/landing.ts", import.meta.url), "utf8");
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(home, /See a real record/);
  assert.match(landing, /id: "mandate"/);
  const verify = readFileSync(new URL("../../verify/src/main.ts", import.meta.url), "utf8");
  assert.match(verify, /view-receipt/);
  assert.match(verify, /view-graph/);
  assert.match(verify, /function currentShareUrl/);
  assert.match(verify, /sharePath: slug \? `\/s\/\$\{slug\}\/` : location\.pathname/);
  assert.equal(verify.includes("graphViewUrl"), false);
  const words = new Set<StatusWord>();
  for (const id of SAMPLE_IDS) {
    for (const node of sampleGraph(id).nodes) {
      if (node.status) words.add(node.status);
    }
  }
  words.add("Tampered");
  for (const word of words) assert.ok(STATUS_WORDS.includes(word));
  const direct = chainFromRecord(verifyDecisionRecord(JSON.parse(sampleDecisionJson())).record!, "Valid");
  assert.equal(direct.synthetic, true);
});
