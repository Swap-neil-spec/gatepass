import tierPolicy from "../../../packages/kit/policy/tier.json";
import {
  buildSampleChain,
  demoPrivateKey,
  issueDecisionRecord,
  verifyDecisionRecord,
  type DecisionRecordDoc,
} from "@gatepass/kit";
import { statusChip } from "../../../packages/ui/src/status.js";
import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { shareUrl } from "../../verify/src/share.js";
import { DESIGN_PARTNER_PLACEHOLDER_URL } from "../../signup/src/partners.js";
import { EARLY_ACCESS } from "../../signup/src/pricing.js";
import { siteFooter, siteHeader } from "./chrome.js";
import { el, h } from "./dom.js";
import { wantsGraph } from "./mandate/model.js";
import { mountMandate } from "./mandate/mount.js";
import { MARS_STILLS, stillFigure } from "./stills.js";

const VALID_SAMPLE_URL = GOLDEN_VERIFY_URL;
const INSTALL_LINE = "npx gatepass-verify --sample";

const policy = tierPolicy as { id: string; version: string };
const sample = buildSampleChain(tierPolicy);
const receipt = sample.chain.find((item) => item.id === sample.focusId) ?? sample.chain[0];
if (!receipt) throw new Error("missing sample receipt");

const validRecord = issueDecisionRecord({
  id: "dr_sample_acat",
  receipt,
  namespaceId: "ns_sample_desk",
  profileId: "gp_ns_sample_desk",
  playbookId: "pb_sample_desk_ops",
  playbookVersion: "2026-10-29",
  policyId: policy.id,
  policyVersion: policy.version,
  prevHash: null,
  auditorPrivateKey: demoPrivateKey("auditor"),
});

const STEPS = [
  "The agent asks to send a status. Sample case ACAT-1182.",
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
    h("section", "section", [h("div", "wrap hero-next", [recordHost])]),
    mandateSection(),
    h("section", "section band", [h("div", "wrap", [wedge(), loop()])]),
    h("section", "section", [h("div", "wrap", [gap(), how(), cadence()])]),
    h("section", "section band", [h("div", "wrap", [verifyBlock()])]),
    h("section", "section", [h("div", "wrap", [videoBlock()])], { id: "sample" }),
    h("section", "section band mars-band", [h("div", "wrap", [marsBlock()])], { id: "mars" }),
    h("section", "section", [h("div", "wrap", [audiences(), openKit()])]),
    h("section", "section band", [h("div", "wrap", [pricing()])], { id: "pricing" }),
    h("section", "section", [h("div", "wrap", [finalCta()])]),
  ], { id: "content" }),
  siteFooter(),
);

paintRecord();
if (!reduce) timer = window.setInterval(advance, 900);
if (wantsGraph(new URLSearchParams(location.search).get("view"))) {
  document.getElementById("mandate")?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
}

function advance(): void {
  if (paused || tampered || step >= 3) {
    window.clearInterval(timer);
    return;
  }
  step += 1;
  paintRecord();
  if (step >= 3) window.clearInterval(timer);
}

function mandateSection(): HTMLElement {
  const section = h("section", "section", [], { id: "mandate", "aria-label": "Mandate chain" });
  const wrap = h("div", "wrap");
  section.append(wrap);
  mountMandate(wrap, {
    context: "apex",
    shareOrigin: "https://verify.usegatepass.com",
    sharePath: "/",
  });
  return section;
}

function hero(): HTMLElement {
  return h("div", "hero-first", [
    h("p", "kicker", ["GatePass"]),
    h("h1", "", ["Check the exact call before it runs."]),
    h("p", "lede", ["One command prints an example record and a link anyone can check. Nothing is sent. No account."]),
    installLine(),
    h("p", "caption", ["Not on npm yet. The package is private. Copying the line does not install it today."]),
    h("p", "note", [
      h("a", "text-link", ["Request access"], { href: "https://signup.usegatepass.com" }),
      " · ",
      h("a", "text-link", ["See a real record"], { href: VALID_SAMPLE_URL }),
      " · ",
      h("a", "text-link", ["Approve an example request"], { href: "/approve/" }),
    ]),
  ]);
}

function installLine(): HTMLElement {
  const code = h("code", "", [INSTALL_LINE]);
  const button = el("button", { type: "button", class: "btn btn-primary", id: "copy-install" });
  button.textContent = "Copy install line";
  button.addEventListener("click", () => {
    copyText(INSTALL_LINE, button);
  });
  return h("div", "install-line", [code, button]);
}

function copyText(line: string, button: HTMLButtonElement): void {
  const clipboard = navigator.clipboard;
  const done = () => {
    button.textContent = "Copied";
    window.setTimeout(() => {
      button.textContent = "Copy install line";
    }, 1600);
    toast("Copied. Paste it in a terminal.");
  };
  if (!clipboard || typeof clipboard.writeText !== "function") {
    toast("Could not copy from this browser. Select the line.");
    return;
  }
  void clipboard.writeText(line).then(done, () => toast("Could not copy from this browser. Select the line."));
}

function copySampleButton(): HTMLButtonElement {
  const button = el("button", { type: "button", class: "btn btn-ghost", id: "copy-sample" });
  button.textContent = "Copy the check link";
  button.addEventListener("click", () => {
    const line = `Valid sample Decision Record. Check the signature: ${VALID_SAMPLE_URL}`;
    const clipboard = navigator.clipboard;
    if (!clipboard || typeof clipboard.writeText !== "function") {
      toast("Could not copy from this browser.");
      return;
    }
    void clipboard.writeText(line).then(
      () => toast("Copied. The line includes the check link."),
      () => toast("Could not copy from this browser."),
    );
  });
  return button;
}

function paintRecord(): void {
  const doc = tampered ? withBadSignature(validRecord) : validRecord;
  const check = verifyDecisionRecord(doc);
  const word = tampered || !check.ok ? "Tampered" : step < 3 ? "Pending" : "Valid";
  const showFacts = word === "Valid" && check.record;
  const open = h("a", "btn btn-secondary", ["Open in verify"], {
    href: shareUrl("https://verify.usegatepass.com", "/", JSON.stringify(doc)),
  });
  const tamper = el("button", { type: "button", class: "btn btn-secondary", id: "tamper" });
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
  pause.setAttribute("aria-pressed", String(paused));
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
  const body = h("div", "", [], { "aria-live": "polite" });
  if (showFacts && check.record) {
    body.append(
      h("p", "mono", [check.record.id]),
      h("p", "", [`${check.record.caseRef} · ${check.record.tool}`]),
      h("p", "mono", [`Args ${short(check.record.argsHash)}`]),
      h("p", "", [`Approver ${check.record.approverLabel ?? check.record.approverId ?? "Standing policy"}`]),
      h("p", "", ["Sample record. Public sample key. Nothing on this page was sent."]),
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
    h("p", "kicker", ["Two parts"]),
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
    handoff(),
  ]);
}

function loop(): HTMLElement {
  const steps: Array<[string, string]> = [
    ["01", "Mars notices a belief an agent is about to act on. Sample findings."],
    ["02", "Three lines for a CISO, SOC analyst, engineer, or founder. No account."],
    ["03", "A paste still reads in Slack or X."],
    ["04", "The same request-access form. No queue size."],
    ["05", "A sample inbox. Local receipts only."],
    ["06", "Missing, Tampered, or Revoked: no heal. Valid: a sample hold. No wire sent."],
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
        "From a checkout of the source. The package is not on npm. The spec is experimental v0.1, not an IETF standard.",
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
  video.poster = "/sample/poster.jpg";
  video.setAttribute("aria-label", "Seventeen second sample GatePass recording");
  const track = el("track", { kind: "captions", srclang: "en", label: "English", src: "/sample/captions.vtt" });
  track.default = true;
  video.append(track);
  void pickClip(video);
  return h("div", "", [
    h("p", "kicker", ["Recording"]),
    h("h2", "", ["The desk, not a trailer."]),
    h("div", "video-frame", [video]),
    h("p", "caption", [
      "Seventeen-second local recording of a sample desk. A person approves, then the page shows Valid, Tampered, and Revoked. No wire was sent. The Mars stills are a separate storyboard, not frames from this file.",
    ]),
    h("div", "stills", MARS_STILLS.map(stillFigure)),
  ]);
}

async function pickClip(video: HTMLVideoElement): Promise<void> {
  let src = "/sample/gatepass-mars-sample.mp4";
  try {
    const response = await fetch("/sample/sample.mp4", { method: "HEAD" });
    if (response.ok) src = "/sample/sample.mp4";
  } catch {
    src = "/sample/gatepass-mars-sample.mp4";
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
      "Mars detects an unsafe belief, writes three lines for a CISO, SOC analyst, engineer, or founder, and suggests a heal. A high-impact hold runs in the sample only when a GatePass Decision Record is Valid. Tampered, Revoked, or missing records do not run. No wire is sent.",
    ]),
    handoff(),
    h("div", "callout", [
      h("p", "", ["No record, no heal. Tampered or Revoked, no heal. Valid, the sample records a hold and says no wire was sent."]),
      h("p", "note", ["GatePass issues the record. Mars consumes it. The Mars product is not linked from this site."]),
    ]),
    h("div", "cta-row", [
      copyBriefButton(),
      h("a", "btn btn-secondary", ["See the Mars loop"], { href: "/mars/" }),
      h("a", "", ["See how verify works"], { href: VALID_SAMPLE_URL }),
    ]),
  ]);
}

function handoff(): HTMLElement {
  return h(
    "div",
    "handoff",
    [
      h("span", "handoff-node", ["Decision Record"]),
      h("span", "handoff-line", [], { role: "presentation" }),
      h("span", "handoff-node handoff-mars", ["Heal"]),
    ],
    { role: "group", "aria-label": "A Decision Record hands off to a heal only when Valid" },
  );
}

function copyBriefButton(): HTMLButtonElement {
  const button = el("button", { type: "button", class: "btn btn-secondary", id: "copy-brief" });
  button.textContent = "Copy the sample brief";
  button.addEventListener("click", () => {
    const still = MARS_STILLS[0];
    const text = still ? [still.title, ...still.body, "", "Sample record. No wire was sent."].join("\n\n") : "";
    const clipboard = navigator.clipboard;
    if (!clipboard || typeof clipboard.writeText !== "function") {
      toast("Could not copy from this browser.");
      return;
    }
    void clipboard.writeText(text).then(
      () => toast("Copied. The brief still reads in a chat."),
      () => toast("Could not copy from this browser."),
    );
  });
  return button;
}

function toast(message: string): void {
  document.querySelector(".toast")?.remove();
  const node = h("div", "toast", [message], { role: "status" });
  document.body.append(node);
  window.setTimeout(() => node.remove(), 2800);
}

function audiences(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["Built for"]),
    h("h2", "", ["Three readers. No logos until there are any."]),
    h("div", "grid-3", [
      fact("Agent builders", "An MCP gate in this repo binds approval to the exact arguments. There is no LangGraph adapter in this repo."),
      fact("Security", "Revocation stays on the record. This is not a certification and not a conformance claim."),
      fact("Finance desks", "A portable record of who approved an agent action. The firm stays responsible. The desk in the sample is not a customer."),
    ]),
  ]);
}

function openKit(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["Open by default"]),
    h("h2", "", ["The spec is experimental."]),
    h("p", "plain", [
      "Nothing is on npm yet. Hosted signing is not for sale on this page.",
    ]),
  ]);
}

function pricing(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", [EARLY_ACCESS.kicker]),
    h("h2", "", [EARLY_ACCESS.title]),
    h("p", "plain", [EARLY_ACCESS.lede]),
    h("div", "grid-3", EARLY_ACCESS.tiers.map((tier) => priceCard(tier.name, tier.price, tier.detail))),
    h("p", "plain", [EARLY_ACCESS.recordkeeping]),
    h("p", "plain", [EARLY_ACCESS.partner]),
    h("div", "cta-row", [
      h("a", "btn btn-secondary", ["Request access"], { href: "https://signup.usegatepass.com" }),
      h("a", "btn btn-secondary", ["Book a design partner slot"], {
        href: DESIGN_PARTNER_PLACEHOLDER_URL,
        rel: "nofollow noopener noreferrer",
      }),
      h("a", "text-link", ["Read the hypotheses"], { href: "/early-access/" }),
    ]),
    h("p", "note", [EARLY_ACCESS.placeholder]),
  ]);
}

function priceCard(name: string, price: string, detail: string): HTMLElement {
  return h("article", "card price", [
    h("p", "kicker", ["Hypothesis"]),
    h("strong", "", [name]),
    h("p", "figure", [price]),
    h("p", "", [detail]),
  ]);
}

function finalCta(): HTMLElement {
  return h("div", "", [
    h("h2", "", ["Check a record, or ask for access."]),
    h("div", "cta-row", [
      h("a", "btn btn-secondary", ["Request access"], { href: "https://signup.usegatepass.com" }),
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
