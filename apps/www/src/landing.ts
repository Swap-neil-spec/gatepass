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
import { bindSpotlight } from "../../../packages/ui/src/spotlight.js";
import { siteFooter, siteHeader } from "./chrome.js";
import { el, h } from "./dom.js";
import { wantsGraph } from "./mandate/model.js";

const VALID_SAMPLE_URL = GOLDEN_VERIFY_URL;
const INSTALL_LINE = "npx gatepass-verify record.json";

const policy = tierPolicy as { id: string; version: string };
const sample = buildSampleChain(tierPolicy);
const receipt = sample.chain.find((item) => item.id === sample.focusId) ?? sample.chain[0];
if (!receipt) throw new Error("missing fixture receipt");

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
  "A caller asks to send a status. Fixture case ACAT-1182.",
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
    h("section", "hero-stage", [
      h("div", "wrap", [
        hero(),
        h("div", "hero-mock", [h("div", "hero-mock-grid", [approvalPhone(), recordHost])]),
      ]),
    ]),
    worksWith(),
    quickstart(),
    components(),
    mandateSection(),
    h("section", "section band", [h("div", "wrap", [wedge(), loop()])]),
    h("section", "section", [h("div", "wrap", [gap(), how(), cadence()])]),
    h("section", "section band", [h("div", "wrap", [verifyBlock()])]),
    h("section", "section", [h("div", "wrap", [videoBlock()])], { id: "recording" }),
    h("section", "section band", [h("div", "wrap", [guardBlock()])], { id: "guard" }),
    h("section", "section", [h("div", "wrap", [audiences(), openKit()])]),
    h("section", "section band", [h("div", "wrap", [pricing()])], { id: "pricing" }),
    h("section", "section", [h("div", "wrap", [contribute()])], { id: "contribute" }),
    h("section", "section band", [h("div", "wrap", [comingNext()])], { id: "coming-next" }),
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
  const start = () => {
    void import("./mandate/mount.js").then(({ mountMandate }) => {
      mountMandate(wrap, {
        context: "apex",
        shareOrigin: "https://verify.usegatepass.com",
        sharePath: "/",
      });
    });
  };
  if (wantsGraph(new URLSearchParams(location.search).get("view")) || !("IntersectionObserver" in window)) {
    start();
  } else {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      start();
    }, { rootMargin: "600px 0px" });
    observer.observe(section);
  }
  return section;
}

function hero(): HTMLElement {
  return h("div", "hero-copy", [
    h("p", "eyebrow-pill", ["Human approval for AI agents"]),
    h("h1", "", ["Check the exact call before it runs."], { id: "hero-title" }),
    h("p", "lede", ["A signed receipt binds the exact tool call. Guard refuses the call when that receipt is missing, changed, or already spent. Anyone can check the record. No account."]),
    installLine(),
    h("p", "caption", ["npx gatepass-verify (0.2.0) is live on npm and checks Decision Records offline. The source is public on GitHub. The npm package gatepass-mcp is not published yet, so run the proxy from the repository."]),
    h("div", "cta-row", [
      h("a", "btn btn-primary", ["See a real record"], { href: VALID_SAMPLE_URL }),
      h("a", "btn btn-secondary", ["Approve an example request"], { href: "/approve/" }),
      h("a", "btn btn-secondary", ["Star on GitHub"], { href: "https://github.com/Swap-neil-spec/gatepass" }),
      h("a", "btn btn-secondary", ["Request access"], { href: "https://signup.usegatepass.com" }),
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
    const line = `Valid fixture Decision Record. Check the signature: ${VALID_SAMPLE_URL}`;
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
      h("p", "mono", [check.record.id.includes("sample") ? "fixture record" : check.record.id]),
      h("p", "", [`${check.record.caseRef} · ${check.record.tool}`]),
      h("p", "mono", [`Args ${short(check.record.argsHash)}`]),
      h("p", "", [`Approver ${check.record.approverLabel ?? check.record.approverId ?? "Standing policy"}`]),
      h("p", "", ["Fixture record. Public test key. Nothing on this page was sent."]),
    );
  } else if (word === "Tampered") {
    body.append(h("p", "", ["The signature does not match. Facts withheld."]));
  } else {
    body.append(h("p", "", [STEPS[step] ?? STEPS[0]]));
  }
  recordHost.replaceChildren(
    h("article", "ink-panel record spotlight sheen", [
      h("div", "record-top", [h("p", "kicker", ["Live check"]), statusChip(word)]),
      steps,
      body,
      h("div", "record-actions", [tamper, pause, open]),
    ]),
  );
  const record = recordHost.querySelector<HTMLElement>(".spotlight");
  if (record) bindSpotlight(record);
}


function worksWith(): HTMLElement {
  const names = ["MCP", "Claude", "Cursor", "LangChain and LangGraph", "OpenAI Agents SDK", "CrewAI", "Vercel AI SDK"];
  return h("section", "works-with", [
    h("div", "wrap", [
      h("p", "", ["Hooks and guides in this repository cover"]),
      h("ul", "", names.map((name) => h("li", "", [name]))),
    ]),
  ], { "aria-label": "Integrations in this repository" });
}

function approvalPhone(): HTMLElement {
  const check = verifyDecisionRecord(validRecord);
  const rec = check.record;
  const rows: Array<[string, string]> = [
    ["Tool", receipt.action],
    ["caseRef", receipt.caseRef],
    ["template", "pending_at_clearing"],
    ["Args hash", rec ? short(rec.argsHash) : short(receipt.argsHash)],
    ["Approver", rec?.approverLabel ?? receipt.approverLabel ?? "J. Rivera, Ops"],
  ];
  const mark = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  mark.setAttribute("viewBox", "0 0 24 24");
  mark.setAttribute("aria-hidden", "true");
  mark.innerHTML =
    '<path d="M5 12.5 10 17.5 19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path>';
  return h("div", "mock-phone", [
    h("div", "mock-screen", [
      h("div", "mock-notch", [], { "aria-hidden": "true" }),
      h("p", "mock-kicker", ["Approval request"]),
      h("p", "mock-title", ["An agent wants to run a tool"]),
      h("dl", "mock-args", rows.map(([k, v]) => h("div", "", [h("dt", "", [k]), h("dd", "", [v])]))),
      h("div", "mock-approve", [
        h("div", "mock-btn approve", ["Approve these exact arguments"], { "aria-hidden": "true" }),
        h("div", "mock-btn deny", ["Deny"], { "aria-hidden": "true" }),
        h("p", "mock-passkey", ["The caller cannot approve itself."]),
      ]),
      h("div", "mock-approved", [h("div", "mock-check", [mark]), h("p", "", ["Approved"])], { "aria-hidden": "true" }),
    ]),
  ], { role: "img", "aria-label": "Approver screen showing the exact tool call and arguments to approve" });
}

function howSteps(): HTMLElement {
  const steps: Array<[string, string, string, Array<[string, string]>]> = [
    ["1", "Ask", "A caller asks to run a tool with exact arguments.", [["tool", "send_status"], ["case", "ACAT-1182"], ["args", "bound"]]],
    ["2", "Approve", "A person approves on a separate page when the action needs one.", [["approver", "J. Rivera, Ops"], ["page", "separate"], ["caller", "cannot approve"]]],
    ["3", "Check", "Guard checks the receipt, spends it once, and then forwards.", [["signature", "Valid"], ["arguments", "match"], ["replay", "refused"]]],
  ];
  return h("div", "how-steps", steps.map(([n, title, body, rows]) =>
    h("article", "how-step", [
      h("div", "step-visual", rows.map(([k, v]) => h("div", "mini-card", [h("span", "", [k]), h("code", v === "Valid" ? "ok" : "", [v])])), { "aria-hidden": "true" }),
      h("span", "step-num", [n]),
      h("h3", "", [title]),
      h("p", "", [body]),
    ]),
  ));
}

function wedge(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["Two parts"]),
    h("h2", "", ["GatePass issues the record. Guard enforces it."]),
    h("div", "grid-2", [
      h("article", "card", [
        h("h3", "", ["GatePass"]),
        h("p", "", ["Permit, approve, receipt, revoke. A portable Decision Record anyone can verify."]),
      ]),
      h("article", "card", [
        h("h3", "", ["Guard"]),
        h("p", "", ["The MCP proxy forwards a tool call only when the receipt matches the exact arguments."]),
      ]),
    ]),
  ]);
}

function loop(): HTMLElement {
  const steps: Array<[string, string]> = [
    ["01", "A caller asks to run a tool with exact arguments."],
    ["02", "Policy returns allow, require approval, or deny."],
    ["03", "A person approves on a separate page when the action needs one."],
    ["04", "GatePass signs a Decision Record for those arguments."],
    ["05", "Guard checks the receipt, spends it once, and then forwards."],
    ["06", "Missing, Tampered, Revoked, or replayed: the tool is not called."],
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
    howSteps(),
    h("div", "grid-4", rows.map(([title, body]) => h("article", "card", [h("h3", "", [title]), h("p", "", [body])]))),
  ]);
}

function cadence(): HTMLElement {
  const lanes: Array<[string, string]> = [
    ["Silent log", "Reads and drafts leave a record. They do not stop the agent."],
    ["Soft remember", "A reversible write can be confirmed once for that argument shape."],
    ["Hard gate", "Money, delete, and an external send stop for a person. The record binds the exact arguments."],
    ["Replay", "A later check walks the log, the previous hash, and the Merkle checkpoint."],
  ];
  return h("div", "", [
    h("p", "kicker", ["The rule"]),
    h("h2", "", ["Receipt everything. Interrupt rarely."]),
    h("p", "plain", [
      "The public pages are the fixture record, the check, Guard, and replay. Silent log and soft remember are the product rule, not a count of use.",
    ]),
    h("div", "grid-4", lanes.map(([title, body]) => h("article", "card", [h("h3", "", [title]), h("p", "", [body])]))),
  ]);
}

function verifyBlock(): HTMLElement {
  return h("div", "grid-2", [
    h("div", "", [
      h("p", "kicker", ["Verify anywhere"]),
      h("h2", "", ["The check runs in the browser."]),
      h("p", "plain", [
        "Valid, Tampered, Revoked, or Rejected when the requester and the approver are the same party. Offline check: npx gatepass-verify. No account. Not a certification.",
      ]),
      h("p", "plain", [
        "Measured Dec 19, 2026 on Node v22.24.0, Intel Xeon: node:crypto verify-only p99 is in bench/latency.md. S1 to S18 conformance is the MCP proxy suite.",
      ]),
      h("p", "note", [h("a", "", ["Open the check"], { href: VALID_SAMPLE_URL })]),
    ]),
    h("div", "", [
      h("pre", "code", ["npx gatepass-verify record.json"]),
      h("p", "caption", [
        "npx gatepass-verify (0.2.0) is live on npm. The source is public on GitHub. The npm package gatepass-mcp is not published yet. The spec is experimental v0.1, not an IETF standard. Hosted signing is not for sale on this page.",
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
  video.setAttribute("aria-label", "Seventeen second fixture GatePass recording");
  const track = el("track", { kind: "captions", srclang: "en", label: "English", src: "/sample/captions.vtt" });
  track.default = true;
  video.append(track);
  pickClip(video);
  return h("div", "", [
    h("p", "kicker", ["Recording"]),
    h("h2", "", ["The desk, not a trailer."]),
    h("div", "video-frame", [video]),
    h("p", "caption", [
      "Seventeen-second local recording of a fixture desk. A person approves, then the page shows Valid, Tampered, and Revoked. No wire was sent.",
    ]),
  ]);
}

function pickClip(video: HTMLVideoElement): void {
  const source = document.createElement("source");
  source.src = "/sample/gatepass-desk-sample.mp4";
  source.type = "video/mp4";
  video.prepend(source);
}

function guardBlock(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["Guard"]),
    h("h2", "", ["The tool runs only after the exact receipt checks out."]),
    h("p", "lede", [
      "Guard is a fail-closed MCP proxy. A missing receipt, a changed argument, a replay, a halted kill switch, or a log write failure refuses the call. Framework adapters sit on the same check: Claude Agent SDK, Anthropic Messages, OpenAI Agents SDK, LangGraph, CrewAI, NeMo Agent Toolkit, and NeMo Guardrails.",
    ]),
    h("div", "callout", [
      h("p", "", ["Passkey approval binds the person to the exact action. The caller cannot approve itself."]),
      h("p", "note", ["Replay reconstructs who approved which call and what was sent. Not a certification."]),
    ]),
    h("div", "cta-row", [
      h("a", "btn btn-secondary", ["See how verify works"], { href: VALID_SAMPLE_URL }),
    ]),
  ]);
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
    h("h2", "", ["Agent builders, security and compliance, and regulated finance."]),
    h("div", "grid-3", [
      fact("Agent builders", "Guard and the TypeScript and Python hooks bind approval to the exact arguments before the tool runs."),
      fact("Security and compliance", "Revocation stays on the record. This is not a certification and not a conformance claim."),
      fact("Regulated finance", "A portable record of who approved an action. The firm stays responsible. The desk on this site is not a customer."),
    ]),
  ]);
}

function openKit(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["Open by default"]),
    h("h2", "", ["The spec is experimental."]),
    h("p", "plain", [
      "npx gatepass-verify (0.2.0) is live on npm. The source is public on GitHub. The npm package gatepass-mcp is not published yet. The spec is experimental v0.1, not an IETF standard. Hosted signing is not for sale on this page.",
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
  return h("div", "cta-panel", [
    h("h2", "", ["Check a record, or ask for access."]),
    h("div", "cta-row", [
      h("a", "btn btn-secondary", ["Request access"], { href: "https://signup.usegatepass.com" }),
      h("a", "btn btn-secondary", ["See a real record"], { href: VALID_SAMPLE_URL }),
    ]),
  ]);
}


function quickstart(): HTMLElement {
  const lines = [
    "git clone https://github.com/Swap-neil-spec/gatepass.git && cd gatepass && npm install",
    "npm run mcp-proxy -- -- node your-mcp-server.js",
  ];
  return h("section", "section", [
    h("div", "wrap", [
      h("p", "kicker", ["Quickstart"]),
      h("h2", "", ["Add GatePass in 3 lines"]),
      h("p", "plain", ["From a checkout of this repository, put the GatePass MCP proxy in front of an MCP server:"]),
      h("pre", "code", [lines.join("\n")]),
      h("p", "plain", [
        "Replace node your-mcp-server.js with the server you already run. A person approves on the page printed to the terminal. The npm package gatepass-mcp is not published, so run the proxy from this repository.",
      ]),
      h("p", "note", [
        h("a", "", ["Client config for Claude Desktop and Cursor"], { href: "https://github.com/Swap-neil-spec/gatepass/blob/main/docs/quickstarts/mcp-clients.md" }),
      ]),
    ]),
  ], { id: "quickstart" });
}

function components(): HTMLElement {
  const items: Array<[string, string]> = [
    ["MCP approval server", "@gatepass/mcp-server handles exact-action passkey approval over MCP. The approver sees the exact arguments and signs the action hash plus a nonce."],
    ["GatePass Guard", "@gatepass/guard is the fail-closed MCP proxy. It forwards a tool call only when the signed record is Valid and matches the tool and arguments."],
    ["TypeScript and Python hooks", "@gatepass/sdk and the Python hook canonicalize the tool arguments with RFC 8785 JCS and ask the approval server."],
    ["RFC 8785 canonical JSON", "Arguments are canonicalized with RFC 8785 JCS and hashed. New records use JCS."],
    ["Phone approver", "The passkey approver PWA is at /approve/. The requests on that page are examples. Nothing is sent."],
    ["Decision Records", "GatePass signs a Decision Record for the approved arguments. npx gatepass-verify 0.2.0 checks a record offline, with no account."],
    ["verify.usegatepass.com", "The public check page reports Valid, Tampered, Revoked, or Rejected for a Decision Record."],
  ];
  return h("section", "section band", [
    h("div", "wrap", [
      h("p", "kicker", ["What ships"]),
      h("h2", "", ["The pieces that bind an approval to the exact call."]),
      h("div", "grid-3", items.map(([title, body]) => fact(title, body))),
    ]),
  ], { id: "components" });
}

function contribute(): HTMLElement {
  const groups: Array<[string, string]> = [
    ["Cryptography and verification", "Ed25519, JCS canonicalization, Decision Records"],
    ["Agent integrations", "MCP, LangChain and LangGraph, OpenAI Agents SDK, CrewAI"],
    ["Approver UX", "PWA, passkeys, mobile"],
    ["Standards", "AP2 mandates, Verifiable Intent, IETF drafts"],
    ["Compliance and audit", "SOC 2 style controls, FINRA and SEC recordkeeping"],
    ["Docs and DevRel", "Guides, examples, website copy"],
    ["Testing and security", "Coverage, conformance, CI, threat model"],
    ["Agent Payments and On-chain", "On-chain agent transaction approval, x402 payments, AP2 mandates"],
  ];
  return h("div", "", [
    h("p", "kicker", ["Open source"]),
    h("h2", "", ["Contribute to GatePass."]),
    h("p", "plain", ["The repository is public. Contributions are welcome."]),
    h("div", "cta-row", [
      h("a", "btn btn-primary", ["View source"], { href: "https://github.com/Swap-neil-spec/gatepass" }),
      h("a", "btn btn-secondary", ["Contributing guide"], { href: "https://github.com/Swap-neil-spec/gatepass/blob/main/CONTRIBUTING.md" }),
      h("a", "btn btn-secondary", ["Good first issues"], { href: "https://github.com/Swap-neil-spec/gatepass/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22" }),
      h("a", "btn btn-secondary", ["Discussions"], { href: "https://github.com/Swap-neil-spec/gatepass/discussions/74" }),
    ]),
    h("div", "grid-4", groups.map(([title, body]) => fact(title, body))),
  ]);
}

function comingNext(): HTMLElement {
  const items = [
    "Publish gatepass-mcp so the proxy can run with npx.",
    "More framework adapters, driven by integration requests.",
    "Passkey approver improvements on mobile.",
    "More receipt and permit formats in the verifier.",
    "Documentation for audit evidence exports.",
    "On-chain agent transaction approval. A human approves the exact transaction an AI agent is about to sign, including chain id, recipient, amount or token, contract address, and function call or calldata, and that approval is bound into a GatePass Decision Record. Planned integrations include x402 payments and AP2 mandates. The core stays chain-neutral: no anchoring and no records written on-chain.",
  ];
  return h("div", "", [
    h("p", "kicker", ["Roadmap"]),
    h("h2", "", ["Coming next"]),
    h("p", "plain", ["Planned work, with no dates promised."]),
    h("ul", "plain-list", items.map((item) => h("li", "", [item]))),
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
