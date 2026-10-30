import tierPolicy from "../../../packages/kit/policy/tier.json";
import {
  buildSampleChain,
  demoPrivateKey,
  issueDecisionRecord,
  verifyDecisionRecord,
  type DecisionRecordDoc,
} from "@gatepass/kit";
import { statusChip } from "../../../packages/ui/src/status.js";
import { shareUrl } from "../../verify/src/share.js";
import { siteFooter, siteHeader } from "./chrome.js";
import { el, h } from "./dom.js";
import { MARS_STILLS, stillFigure } from "./stills.js";

const VALID_SAMPLE_URL =
  "https://verify.usegatepass.com/#gp=eyJ2IjoxLCJraW5kIjoiZ2F0ZXBhc3MuZGVjaXNpb24iLCJpZCI6ImRyX3NhbXBsZV9hY2F0IiwibmFtZXNwYWNlSWQiOiJuc19kZW1vX2JkIiwicHJvZmlsZUlkIjoiZ3BfbnNfZGVtb19iZCIsInBsYXlib29rSWQiOiJwYl9kZW1vX2JkX29wcyIsInBsYXlib29rVmVyc2lvbiI6IjIwMjYtMTAtMjkiLCJwb2xpY3lJZCI6InRpZXItc3ludGhldGljLXYxIiwicG9saWN5VmVyc2lvbiI6IjIwMjYtMTAtMjgiLCJmaXJtSWQiOiJmaXJtX2RlbW9fYmQiLCJhZ2VudElkIjoiZHJhZnRlci0wMiIsInBlcm1pdElkIjoicG1fYWNhdF9zdGF0dXMiLCJ0b29sIjoic2VuZF9zdGF0dXMiLCJjYXNlUmVmIjoiQUNBVC0xMTgyIiwiYXJnc0hhc2giOiJzaGEyNTY6OGIyNTFiYTA5YjgwZTU0YzRhYWJiOGQzNjBhZTJiMGNhYmViMjkzODU5MWNmMTFlNTZmMDNkYmM3MWYyZDViMSIsImFjdGlvbkhhc2giOiJzaGEyNTY6ZDc5YzBjNWE4OGE2MDdjMDM0Y2Q4YTBkYzJmZTg3ZmJkNDdjMWU0ODYzMGZiYzczYzBiYWExMzgxMTZhZTc0OCIsImFwcHJvdmVySWQiOiJvcHNfal9yaXZlcmEiLCJhcHByb3ZlckxhYmVsIjoiSi4gUml2ZXJhLCBPcHMiLCJwcmVzZW5jZSI6InNvZnR3YXJlIiwicmV2b2tlU3RhdHVzIjoiYWN0aXZlIiwicmVzdWx0Ijoid291bGRfaGF2ZV9zZW50IiwicmVjZWlwdElkIjoiZ3BfcmNfN1EyWCIsInJlY2VpcHRIYXNoIjoic2hhMjU2OjgzMTNiZGE4NTM0YmQ2YjUxNmZjYTNiN2YxYTZiOWU0ZGNjOWYzNGI2NGQ0YzE3ZjYyODE3M2EzMDZiOGQwNWUiLCJwcmV2SGFzaCI6bnVsbCwiYXQiOiIyMDI2LTEwLTI4VDE4OjAyOjE0LjAwMFoiLCJzeW50aGV0aWMiOnRydWUsIm1vZGVsVmVyc2lvbiI6bnVsbCwicHJvbXB0SGFzaCI6bnVsbCwib3V0cHV0SGFzaCI6bnVsbCwiYWxnIjoiZWQyNTUxOSIsInB1YmxpY0tleSI6IjVkMzU4YzAxMjQxZTAxY2JlMzk3OWU2MGZkYzhkYWM0YWQ1ZjI5OWY4Nzk4M2E1NTJhYzcwOTQ3YjEyNzA0NzkiLCJwYXlsb2FkSGFzaCI6InNoYTI1NjpjNzRjOWNhMzg2YzdkNGViMjY3ZDgwMTM3ODM5MWRkM2JlMDJjMTcyZTcyNDUxOWM0MmM0NzQwMGZkNzEyOTBkIiwic2lnbmF0dXJlIjoiZjdmZjgxZDJmNmUwYWZhYWYwZWViMjUwM2VmYmYyZDFjYzA5YTgzMjEzNTVjMzk5NTg3ZWQ4ODIwYjhlMTg1MDgxNmVkNTNlYWQ5NDVjMWJmNjFlOWQ0ZGU3ZjU3MWM1NTNlZDdkYjk1OTk3MzlkZjY2ZjhkZDdhYjY1NDdkMDAifQ";

const policy = tierPolicy as { id: string; version: string };
const sample = buildSampleChain(tierPolicy);
const receipt = sample.chain.find((item) => item.id === sample.focusId) ?? sample.chain[0];
if (!receipt) throw new Error("missing sample receipt");

const validRecord = issueDecisionRecord({
  id: "dr_sample_acat",
  receipt,
  namespaceId: "ns_demo_bd",
  profileId: "gp_ns_demo_bd",
  playbookId: "pb_demo_bd_ops",
  playbookVersion: "2026-10-29",
  policyId: policy.id,
  policyVersion: policy.version,
  prevHash: null,
  auditorPrivateKey: demoPrivateKey("auditor"),
});

const STEPS = [
  "The agent asks to send a status. Synthetic case ACAT-1182.",
  "A different person approves. The same party would be Rejected.",
  "GatePass issues the signed Decision Record.",
  "The signature matches. The arguments are bound.",
];

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let step = reduce ? 3 : 0;
let tampered = false;
let paused = reduce;
let timer = 0;

const recordHost = h("div", "");
const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

app.append(
  siteHeader("home"),
  h("main", "", [
    h("div", "wrap", [hero()]),
    h("section", "section band", [h("div", "wrap", [wedge(), loop()])]),
    h("section", "section", [h("div", "wrap", [gap(), how(), cadence()])]),
    h("section", "section band", [h("div", "wrap", [verifyBlock()])]),
    h("section", "section", [h("div", "wrap", [videoBlock()])], { id: "demo" }),
    h("section", "section band", [h("div", "wrap", [marsBlock()])], { id: "mars" }),
    h("section", "section", [h("div", "wrap", [audiences(), openKit()])]),
    h("section", "section band", [h("div", "wrap", [pricing()])], { id: "pricing" }),
    h("section", "section", [h("div", "wrap", [finalCta()])]),
  ]),
  siteFooter(),
);

paintRecord();
if (!reduce) timer = window.setInterval(advance, 900);

function advance(): void {
  if (paused || tampered || step >= 3) {
    window.clearInterval(timer);
    return;
  }
  step += 1;
  paintRecord();
  if (step >= 3) window.clearInterval(timer);
}

function hero(): HTMLElement {
  return h("div", "hero-grid", [
    h("div", "hero-copy", [
      h("p", "kicker", ["Agent Action Receipts"]),
      h("h1", "", ["Every agent action, with a verifiable receipt."]),
      h("p", "lede", [
        "Open Decision Records: proof a person approved exactly these arguments. Portable, verifiable by anyone, revocable.",
      ]),
      h("p", "lede", ["Receipt everything. Interrupt rarely. A hard stop is only for the irreversible call."]),
      h("p", "sibling", [
        "Mars writes role-tailored briefs and heals only when a GatePass Decision Record verifies Valid.",
      ]),
      h("div", "cta-row", [
        h("a", "btn btn-primary", ["Request access"], { href: "https://signup.usegatepass.com" }),
        h("a", "btn btn-secondary", ["See a real record"], { href: VALID_SAMPLE_URL }),
        h("a", "text-link", ["Read the experimental spec"], { href: "/SPEC.md" }),
      ]),
    ]),
    recordHost,
  ]);
}

function paintRecord(): void {
  const doc = tampered ? withBadSignature(validRecord) : validRecord;
  const check = verifyDecisionRecord(doc);
  const word = tampered || !check.ok ? "Tampered" : step < 3 ? "Pending" : "Valid";
  const showFacts = word === "Valid" && check.record;
  const open = h("a", "btn btn-secondary", ["Open in verify"], {
    href: shareUrl("https://verify.usegatepass.com", "/", JSON.stringify(doc)),
  });
  const tamper = el("button", { type: "button", class: "btn btn-primary", id: "tamper" });
  tamper.textContent = tampered ? "Restore" : "Tamper it";
  tamper.addEventListener("click", () => {
    tampered = !tampered;
    paused = true;
    window.clearInterval(timer);
    if (!tampered) step = 3;
    paintRecord();
  });
  const pause = el("button", { type: "button", class: "btn btn-ghost btn-sm" });
  pause.textContent = paused ? "Play" : "Pause";
  pause.addEventListener("click", () => {
    paused = !paused;
    if (!paused && step < 3 && !tampered) timer = window.setInterval(advance, 900);
    paintRecord();
  });
  const steps = h("div", "steps", []);
  ["Permit", "Approve", "Receipt", "Valid"].forEach((label, index) => {
    const button = el("button", { type: "button" });
    button.textContent = label;
    if (!tampered && index === Math.min(step, 3)) button.setAttribute("aria-current", "step");
    button.addEventListener("click", () => {
      paused = true;
      window.clearInterval(timer);
      tampered = false;
      step = index;
      paintRecord();
    });
    steps.append(button);
  });
  const body = h("div", "", []);
  if (showFacts && check.record) {
    body.append(
      h("p", "mono", [check.record.id]),
      h("p", "", [`${check.record.caseRef} · ${check.record.tool}`]),
      h("p", "mono", [`Args ${short(check.record.argsHash)}`]),
      h("p", "", [`Approver ${check.record.approverLabel ?? check.record.approverId ?? "Standing policy"}`]),
      h("p", "", ["Synthetic Demo BD. Public demo key. Presence on this sample is software, not webauthn_local."]),
    );
  } else if (word === "Tampered") {
    body.append(h("p", "", ["The signature does not match. Facts withheld."]));
  } else {
    body.append(h("p", "", [STEPS[step] ?? STEPS[0]]));
  }
  recordHost.replaceChildren(
    h("article", "ink-panel record", [
      h("div", "record-top", [h("p", "kicker", ["Live check"]), statusChip(word)]),
      steps,
      body,
      h("div", "record-actions", [tamper, pause, open]),
    ]),
  );
}

function wedge(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["One venture"]),
    h("h2", "", ["GatePass issues the record. Mars consumes it."]),
    h("div", "grid-2", [
      h("article", "card", [
        h("h3", "", ["GatePass"]),
        h("p", "", ["Permit, approve, receipt, revoke. A portable Decision Record anyone can verify."]),
      ]),
      h("article", "card mars-card", [
        h("h3", "", ["Mars"]),
        h("p", "", ["Detect an unsafe belief, write a role brief, and suggest a heal that waits for Valid."]),
      ]),
    ]),
    h("hr", "handoff-line"),
  ]);
}

function loop(): HTMLElement {
  const steps: Array<[string, string]> = [
    ["01", "Mars notices a belief an agent is about to act on. Sample findings."],
    ["02", "Three lines for a CISO, SOC analyst, engineer, or founder. No account."],
    ["03", "A paste still reads in Slack or X."],
    ["04", "The same request-access form. No queue size."],
    ["05", "A synthetic inbox. Local receipts only."],
    ["06", "Missing, Tampered, or Revoked: no heal. Valid: a demo hold. No wire sent."],
  ];
  return h("div", "", [
    h("div", "loop", steps.map(([n, text]) => h("article", "", [h("span", "", [n]), h("p", "", [text])]))),
  ]);
}

function gap(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["The gap"]),
    h("h2", "", ["Agents act. The approval does not travel."]),
    h("div", "grid-3", [
      fact("A chat log is not permission.", "The yes has to name the arguments."),
      fact("A screenshot is not a receipt.", "Someone else should be able to check it."),
      fact("A changed argument needs a new decision.", "The old signature should fail."),
    ]),
  ]);
}

function how(): HTMLElement {
  const rows: Array<[string, string]> = [
    ["Permit", "What the agent is allowed to ask."],
    ["Approve", "A person, when the action needs one."],
    ["Receipt", "A signed Decision Record."],
    ["Revoke", "The authority no longer stands."],
  ];
  return h("div", "", [
    h("p", "kicker", ["How it works"]),
    h("h2", "", ["Four steps. Then anyone can check."]),
    h("div", "grid-4", rows.map(([title, body]) => h("article", "card", [h("h3", "", [title]), h("p", "", [body])]))),
  ]);
}

function cadence(): HTMLElement {
  const lanes: Array<[string, string]> = [
    ["Silent log", "Reads and drafts leave a record. They do not stop the agent."],
    ["Soft remember", "A reversible write can be confirmed once for that argument shape."],
    ["Hard gate", "Money, delete, and an external send stop for a person. The record binds the exact arguments."],
    ["Mars", "A high-impact heal waits for Valid. Missing, Tampered, or Revoked: no heal. No wire is sent."],
  ];
  return h("div", "", [
    h("p", "kicker", ["The rule"]),
    h("h2", "", ["Receipt everything. Interrupt rarely."]),
    h("p", "plain", [
      "The public pages today are the signed sample, the check, and this Mars story. Silent log and soft remember are the product rule, not a count of use.",
    ]),
    h("div", "grid-4", lanes.map(([title, body]) => h("article", title === "Mars" ? "card mars-card" : "card", [h("h3", "", [title]), h("p", "", [body])]))),
  ]);
}

function verifyBlock(): HTMLElement {
  return h("div", "grid-2", [
    h("div", "", [
      h("p", "kicker", ["Verify anywhere"]),
      h("h2", "", ["The check runs in the browser."]),
      h("p", "plain", [
        "Valid, Tampered, Revoked, or Rejected when the requester and the approver are the same party. No account. Not a certification.",
      ]),
      h("p", "note", [h("a", "", ["Open the check"], { href: VALID_SAMPLE_URL })]),
    ]),
    h("div", "", [
      h("pre", "code", ["npm run verifier -- record.json"]),
      h("p", "caption", [
        "From a checkout of this repository. The package is not on npm. Apache-2.0 is planned. The spec is experimental v0.1, not an IETF standard. The repository is still private.",
      ]),
    ]),
  ]);
}

function videoBlock(): HTMLElement {
  const video = el("video");
  video.controls = true;
  video.playsInline = true;
  video.muted = true;
  video.preload = "metadata";
  video.poster = "/demo/poster.jpg";
  video.setAttribute("aria-label", "Seventeen second synthetic GatePass recording");
  const track = el("track", { kind: "captions", srclang: "en", label: "English", src: "/demo/captions.vtt" });
  track.default = true;
  video.append(track);
  void pickClip(video);
  return h("div", "", [
    h("p", "kicker", ["Recording"]),
    h("h2", "", ["The desk, not a trailer."]),
    h("div", "video-frame", [video]),
    h("p", "caption", [
      "Seventeen-second local recording, synthetic Demo BD. Checkbox approve (passkey_stub, not webauthn_local), record dr_tier_0, then Valid, Tampered, revoke, and Revoked. The clip does not show Rejected or the localhost WebAuthn ceremony. No wire was sent. The Mars stills are a separate storyboard, not frames from this file.",
    ]),
    h("div", "stills", MARS_STILLS.map(stillFigure)),
  ]);
}

async function pickClip(video: HTMLVideoElement): Promise<void> {
  let src = "/demo/gatepass-mars-demo.mp4";
  try {
    const response = await fetch("/demo/demo.mp4", { method: "HEAD" });
    if (response.ok) src = "/demo/demo.mp4";
  } catch {
    src = "/demo/gatepass-mars-demo.mp4";
  }
  const source = document.createElement("source");
  source.src = src;
  source.type = "video/mp4";
  video.prepend(source);
  video.load();
}

function marsBlock(): HTMLElement {
  return h("div", "", [
    h("p", "kicker mars-kicker", ["Mars"]),
    h("h2", "", ["Role-tailored briefs. Heals that wait for Valid."]),
    h("p", "lede", [
      "Mars detects an unsafe belief, writes three lines for a CISO, SOC analyst, engineer, or founder, and suggests a heal. A high-impact hold runs in the demo only when a GatePass Decision Record is Valid. Tampered, Revoked, or missing records do not run. No wire is sent.",
    ]),
    h("div", "callout", [
      h("p", "", ["No record → no heal. Tampered or Revoked → no heal. Valid → the demo records a hold and says no wire was sent."]),
      h("p", "note", ["GatePass issues the record. Mars consumes it. The brief demo ships with the Mars host. It is not linked here."]),
    ]),
    h("div", "cta-row", [
      h("a", "btn btn-secondary", ["See the Mars loop"], { href: "/mars/" }),
      h("a", "", ["See how verify works"], { href: "https://verify.usegatepass.com" }),
    ]),
  ]);
}

function audiences(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["Built for"]),
    h("h2", "", ["Three readers. No logos until there are any."]),
    h("div", "grid-3", [
      fact("Agent builders", "An MCP gate in this repo binds approval to the exact arguments. There is no LangGraph adapter in this repo."),
      fact("Security", "Revocation stays on the record. This is not a certification and not a conformance claim."),
      fact("Finance desks", "A portable record of who approved an agent action. The firm stays responsible. The desk in the demo is synthetic."),
    ]),
  ]);
}

function openKit(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["Open by default"]),
    h("h2", "", ["The spec is in the repo. The release is not public yet."]),
    h("p", "plain", [
      "Apache-2.0 is planned for the spec and the verifier. Nothing is on npm. Hosted signing is not a product you can buy on this page.",
    ]),
  ]);
}

function pricing(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["Pricing"]),
    h("h2", "", ["No price is published."]),
    h("div", "grid-3", [
      h("article", "card price", [h("strong", "", ["Kit"]), h("p", "", ["In this private repository. Not a public download yet."])]),
      h("article", "card price", [h("strong", "", ["Team"]), h("p", "", ["Request access. No price and no seat count."])]),
      h("article", "card price", [h("strong", "", ["Enterprise"]), h("p", "", ["Request access. No price is published."])]),
    ]),
  ]);
}

function finalCta(): HTMLElement {
  return h("div", "", [
    h("h2", "", ["Check a record, or ask for access."]),
    h("div", "cta-row", [
      h("a", "btn btn-primary", ["Request access"], { href: "https://signup.usegatepass.com" }),
      h("a", "btn btn-secondary", ["See a real record"], { href: VALID_SAMPLE_URL }),
    ]),
  ]);
}

function fact(title: string, body: string): HTMLElement {
  return h("article", "card", [h("h3", "", [title]), h("p", "", [body])]);
}

function withBadSignature(doc: DecisionRecordDoc): DecisionRecordDoc {
  const last = doc.signature.slice(-1);
  return { ...doc, signature: `${doc.signature.slice(0, -1)}${last === "a" ? "b" : "a"}` };
}

function short(value: string): string {
  if (value.length <= 22) return value;
  return `${value.slice(0, 12)}…${value.slice(-4)}`;
}
