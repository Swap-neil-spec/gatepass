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
import { siteFooter, siteHeader } from "./chrome.js";
import { el, h } from "./dom.js";
import { MARS_STILLS, stillFigure } from "./stills.js";
import { track } from "../../signup/src/track.js";

const HEADLINE = "Every agent action, with a verifiable receipt.";
const VALID_SAMPLE_URL = GOLDEN_VERIFY_URL;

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

const recordHost = h("div", "stage-slot");
const heroCta = h("a", "btn btn-primary", ["Request access"], {
  href: "https://signup.usegatepass.com/",
  id: "hero-cta",
});
const floatCta = h("a", "float-cta", ["Request access"], { href: "https://signup.usegatepass.com/" });

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

app.append(
  siteHeader("home", { overlay: true }),
  h("main", "", [
    hero(),
    h("section", "section", [h("div", "wrap", [gap()])]),
    h("section", "section", [h("div", "wrap", [facts()])]),
    h("section", "section", [h("div", "wrap", [how()])]),
    h("section", "section", [h("div", "wrap", [verifyBlock()])]),
    h("section", "section", [h("div", "wrap", [cadence()])]),
    h("section", "section", [h("div", "wrap", [videoBlock()])], { id: "walkthrough" }),
    h("section", "section mars-band", [h("div", "wrap", [marsBlock()])], { id: "mars" }),
    h("section", "section", [h("div", "wrap", [audiences()])]),
    h("section", "section", [h("div", "wrap", [openKit()])]),
    h("section", "section", [h("div", "wrap", [pricing()])], { id: "pricing" }),
    h("section", "section", [h("div", "wrap", [faq()])]),
    h("section", "section close", [h("div", "wrap", [finalCta()])]),
  ], { id: "content" }),
  siteFooter(),
  floatCta,
);

paintRecord();
watchHeroCta();
track("opened");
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

function watchHeroCta(): void {
  if (!("IntersectionObserver" in window)) return;
  const watcher = new IntersectionObserver((entries) => {
    const entry = entries[0];
    if (!entry) return;
    floatCta.classList.toggle("is-on", !entry.isIntersecting);
  });
  watcher.observe(heroCta);
}

function hero(): HTMLElement {
  const comma = HEADLINE.indexOf(",");
  const title = h("h1", "", [HEADLINE.slice(0, comma + 1), document.createElement("br"), HEADLINE.slice(comma + 1).trim()]);
  return h("section", "hero", [
    h("div", "letterhead", [
      sealField(),
      h("div", "hero-copy", [
        h("p", "kicker", ["Record of Trust"]),
        title,
        h("p", "sub", [
          "GatePass records permit, approve, receipt, and revoke as a signed Decision Record anyone can verify.",
        ]),
        h("div", "cta-row", [heroCta]),
      ]),
    ]),
    recordHost,
  ]);
}

function sealField(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "seal-field");
  svg.setAttribute("viewBox", "0 0 420 420");
  svg.setAttribute("aria-hidden", "true");
  const rings = ["188", "156", "118", "78"];
  for (const radius of rings) {
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", "210");
    circle.setAttribute("cy", "210");
    circle.setAttribute("r", radius);
    svg.append(circle);
  }
  const tick = document.createElementNS("http://www.w3.org/2000/svg", "path");
  tick.setAttribute("d", "M168 214 l28 28 62-74");
  svg.append(tick);
  return svg;
}

function copySampleButton(): HTMLButtonElement {
  const button = el("button", { type: "button", class: "quiet-link copy-link", id: "copy-sample" });
  button.textContent = "Copy the check link";
  button.addEventListener("click", () => {
    const line = `Valid Decision Record, synthetic sample. Check the signature: ${VALID_SAMPLE_URL}`;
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
  const tamper = el("button", { type: "button", class: "btn btn-primary", id: "tamper" });
  tamper.textContent = tampered ? "Restore" : "Tamper it";
  tamper.addEventListener("click", () => {
    tampered = !tampered;
    paused = true;
    window.clearInterval(timer);
    if (!tampered) step = 3;
    track("tamper_flip");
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
  const body = h("div", "record-body", [], { "aria-live": "polite" });
  if (showFacts && check.record) {
    body.append(
      h("p", "mono", [check.record.id]),
      h("p", "", [`${check.record.caseRef} · ${check.record.tool}`]),
      h("p", "mono", [`Args ${short(check.record.argsHash)}`]),
      h("p", "", [`Approver ${check.record.approverLabel ?? check.record.approverId ?? "Standing policy"}`]),
      h("p", "", ["Synthetic sample. Public signing key. Nothing on this page was sent."]),
    );
  } else if (word === "Tampered") {
    body.append(h("p", "", ["The signature does not match. Facts withheld."]));
  } else {
    body.append(h("p", "", [STEPS[step] ?? STEPS[0]]));
  }
  recordHost.replaceChildren(
    h("div", "record-stage", [
      h("p", "stage-label", ["Decision Record, synthetic sample"]),
      h("article", "ink-panel record", [
        h("div", "record-top", [h("p", "kicker", ["Live check"]), statusChip(word)]),
        steps,
        body,
        h("div", "record-actions", [tamper, pause, open]),
      ]),
    ]),
  );
}

function gap(): HTMLElement {
  return h("div", "", [
    intro("The gap", "Agents act. The approval does not travel."),
    hairlines([
      ["A chat log is not permission.", "The yes has to name the arguments."],
      ["A screenshot is not a receipt.", "Someone else should be able to check it."],
      ["A changed argument needs a new decision.", "The old signature should fail."],
    ]),
  ]);
}

function facts(): HTMLElement {
  const rows: Array<[string, string, string]> = [
    ["4", "Steps on a record", "Permit, approve, receipt, revoke."],
    ["5", "Ways a check can read", "Valid, Tampered, Revoked, Rejected, or Pending."],
    ["0", "Wires this page sends", "A Valid record can hold an action. No wire is sent."],
  ];
  return h("div", "", [
    intro("The record", "Three facts. No customer count."),
    h(
      "div",
      "stat-list",
      rows.map(([n, title, body]) =>
        h("article", "", [h("p", "stat-num", [n]), h("div", "stat-copy", [h("h3", "", [title]), h("p", "", [body])])]),
      ),
    ),
  ]);
}

function how(): HTMLElement {
  const rows: Array<[string, string, string]> = [
    ["01", "Permit", "What the agent is allowed to ask."],
    ["02", "Approve", "A person, when the action needs one."],
    ["03", "Receipt", "A signed Decision Record."],
    ["04", "Revoke", "The authority no longer stands."],
  ];
  return h("div", "", [
    intro("How it works", "Four steps. Then anyone can check."),
    h(
      "div",
      "stat-list",
      rows.map(([n, title, body]) =>
        h("article", "", [h("p", "stat-num", [n]), h("div", "stat-copy", [h("h3", "", [title]), h("p", "", [body])])]),
      ),
    ),
  ]);
}

function cadence(): HTMLElement {
  return h("div", "", [
    intro("The rule", "Receipt everything. Interrupt rarely."),
    h("p", "plain center-note", [
      "Silent log and soft remember are the product rule, not a count of use. The public pages are the signed sample, the check, and the Mars story.",
    ]),
    hairlines([
      ["Silent log", "Reads and drafts leave a record. They do not stop the agent."],
      ["Soft remember", "A reversible write can be confirmed once for that argument shape."],
      ["Hard gate", "Money, delete, and an external send stop for a person. The record binds the exact arguments."],
      ["Mars", "A high-impact heal waits for Valid. Missing, Tampered, or Revoked: no heal. No wire is sent."],
    ]),
  ]);
}

function verifyBlock(): HTMLElement {
  return h("div", "", [
    intro(
      "Verify anywhere",
      "The check runs in the browser.",
      "Valid, Tampered, Revoked, or Rejected when the requester and the approver are the same party. No account. Not a certification.",
    ),
    h("div", "code-stage", [
      h("pre", "code", ["npm run verifier -- record.json"]),
      h("p", "caption", [
        "From a checkout of the source. The package is not on npm. Spec v0.1 is not an IETF standard.",
      ]),
    ]),
    h("p", "quiet-row", [
      h("a", "quiet-link", ["See a real record"], { href: VALID_SAMPLE_URL }),
      copySampleButton(),
    ]),
  ]);
}

function videoBlock(): HTMLElement {
  const video = el("video");
  video.controls = true;
  video.playsInline = true;
  video.muted = true;
  video.preload = "metadata";
  video.poster = "/walkthrough/poster.jpg";
  video.setAttribute("aria-label", "Seventeen second GatePass product walkthrough");
  const track = el("track", { kind: "captions", srclang: "en", label: "English", src: "/walkthrough/captions.vtt" });
  track.default = true;
  video.append(track);
  void pickClip(video);
  return h("div", "", [
    intro("Walkthrough", "The desk, not a trailer."),
    h("div", "video-frame", [video]),
    h("p", "caption", [
      "Seventeen seconds. A person approves, then the page shows Valid, Tampered, and Revoked. No wire was sent. The Mars stills are a separate storyboard.",
    ]),
    h("div", "stills", MARS_STILLS.map(stillFigure)),
    h("div", "cta-row", [
      h("a", "btn btn-primary", ["Request access"], { href: "https://signup.usegatepass.com/" }),
    ]),
  ]);
}

async function pickClip(video: HTMLVideoElement): Promise<void> {
  let src = "/walkthrough/gatepass-mars-walkthrough.mp4";
  try {
    const response = await fetch("/walkthrough/walkthrough.mp4", { method: "HEAD" });
    if (response.ok) src = "/walkthrough/walkthrough.mp4";
  } catch {
    src = "/walkthrough/gatepass-mars-walkthrough.mp4";
  }
  const source = document.createElement("source");
  source.src = src;
  source.type = "video/mp4";
  video.prepend(source);
  video.load();
}

function marsBlock(): HTMLElement {
  return h("div", "", [
    intro(
      "Mars",
      "Role-tailored briefs. Heals that wait for Valid.",
      "Mars names an unsafe belief, writes three lines for a CISO, SOC analyst, engineer, or founder, and suggests a heal. A high-impact hold runs only when a GatePass Decision Record is Valid. Tampered, Revoked, or missing records do not run. No wire is sent.",
    ),
    handoff(),
    h("div", "callout", [
      h("p", "", ["No record, no heal. Tampered or Revoked, no heal. A Valid record holds the action. No wire is sent."]),
      h("p", "note", ["GatePass issues the record. Mars consumes it. The Mars product is not linked from this site."]),
    ]),
    marsLoop(),
    h("div", "cta-row", [
      copyBriefButton(),
      h("a", "btn btn-secondary", ["See the Mars loop"], { href: "/mars/" }),
      h("a", "quiet-link", ["See how verify works"], { href: VALID_SAMPLE_URL }),
    ]),
  ]);
}

function marsLoop(): HTMLElement {
  const steps: Array<[string, string]> = [
    ["01", "Mars notices a belief an agent is about to act on. Sample findings."],
    ["02", "Three lines for a CISO, SOC analyst, engineer, or founder. No account."],
    ["03", "A paste still reads in Slack or X."],
    ["04", "The same request-access form. No queue size."],
    ["05", "A synthetic inbox. Local receipts only."],
    ["06", "Missing, Tampered, or Revoked: no heal. Valid: a hold. No wire sent."],
  ];
  return h(
    "div",
    "hairline mars-loop",
    steps.map(([n, text]) => h("article", "", [h("span", "loop-num", [n]), h("p", "", [text])])),
  );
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
  const button = el("button", { type: "button", class: "btn btn-primary", id: "copy-brief" });
  button.textContent = "Copy the sample brief";
  button.addEventListener("click", () => {
    const still = MARS_STILLS[0];
    const text = still ? [still.title, ...still.body, "", "Synthetic sample. No wire was sent."].join("\n\n") : "";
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
    intro("Built for", "Three readers. No logos until there are any."),
    hairlines([
      ["Agent builders", "An MCP gate binds approval to the exact arguments. There is no LangGraph adapter."],
      ["Security", "Revocation stays on the record. This is not a certification and not a conformance claim."],
      ["Finance desks", "A portable record of who approved an agent action. The firm stays responsible. The desk in the sample is synthetic."],
    ]),
  ]);
}

function openKit(): HTMLElement {
  return h("div", "", [
    intro("Open by default", "Spec v0.1.", "Nothing is on npm. Hosted signing is not for sale on this page. The spec is not an IETF standard."),
  ]);
}

function pricing(): HTMLElement {
  return h("div", "", [
    intro("Pricing", "No price is published."),
    h("p", "plain center-note", [
      "The check stays free. Hosted issuing, revoke and retention, and approvals are the paid layer. No price is set.",
    ]),
    hairlines([
      ["Check", "Verify a Decision Record in the browser. No account. Not a certification."],
      ["Issuer", "Hosted signing keys and playbook-scoped permits. Request access."],
      ["Revoke and retention", "A revoke list, a retention window, and an export an auditor can read. Not a certification."],
      ["Approvals", "A person approves the exact arguments. Request access. No seat count."],
    ]),
    h("div", "cta-row", [h("a", "btn btn-primary", ["Request access"], { href: "https://signup.usegatepass.com/" })]),
  ]);
}

function faq(): HTMLElement {
  const items: Array<[string, string]> = [
    [
      "Is the check a certification?",
      "No. It reports Valid, Tampered, Revoked, or Rejected. Rejected means the requester and the approver are the same party. Not a certification.",
    ],
    [
      "Is the package on npm?",
      "No. Nothing is on npm. Spec v0.1 is not an IETF standard. The check runs from a checkout of the source.",
    ],
    [
      "Does a Valid record send a wire?",
      "No. A Valid record can hold an action. No wire is sent. Nothing on this page was sent.",
    ],
    [
      "Where do the sample records come from?",
      "A public signing key. The desk is synthetic. Sample findings are not a customer and not a production tool.",
    ],
    [
      "Why is there no logo row?",
      "There is no customer list on this site, and no metric that stands in for one.",
    ],
  ];
  const list = h("div", "faq", []);
  for (const [question, answer] of items) {
    const details = el("details");
    details.append(h("summary", "", [question]), h("p", "", [answer]));
    list.append(details);
  }
  return h("div", "", [intro("Questions", "Plain answers."), list]);
}

function finalCta(): HTMLElement {
  return h("div", "close-copy", [
    h("h2", "", ["Check a record, or ask for access."]),
    h("div", "cta-row", [h("a", "btn btn-primary", ["Request access"], { href: "https://signup.usegatepass.com/" })]),
    h("p", "quiet-row", [h("a", "quiet-link", ["See a real record"], { href: VALID_SAMPLE_URL })]),
  ]);
}

function intro(kicker: string, title: string, lede?: string): HTMLElement {
  const children: Array<Node | string> = [h("p", "kicker", [kicker]), h("h2", "", [title])];
  if (lede) children.push(h("p", "lede", [lede]));
  return h("div", "section-intro", children);
}

function hairlines(rows: Array<[string, string]>): HTMLElement {
  return h(
    "div",
    "hairline",
    rows.map(([title, body]) => h("article", "", [h("h3", "", [title]), h("p", "", [body])])),
  );
}

function withBadSignature(doc: DecisionRecordDoc): DecisionRecordDoc {
  const last = doc.signature.slice(-1);
  return { ...doc, signature: `${doc.signature.slice(0, -1)}${last === "a" ? "b" : "a"}` };
}

function short(value: string): string {
  if (value.length <= 22) return value;
  return `${value.slice(0, 12)}…${value.slice(-4)}`;
}
