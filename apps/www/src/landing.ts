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

const CHECK_URL = GOLDEN_VERIFY_URL;

const policy = tierPolicy as { id: string; version: string };
const chain = buildSampleChain(tierPolicy);
const receipt = chain.chain.find((item) => item.id === chain.focusId) ?? chain.chain[0];
if (!receipt) throw new Error("missing receipt");

const validRecord = issueDecisionRecord({
  id: "dr_acat_1182",
  receipt,
  namespaceId: "ns_desk",
  profileId: "gp_desk",
  playbookId: "pb_ops",
  playbookVersion: "2026-10-29",
  policyId: policy.id,
  policyVersion: policy.version,
  prevHash: null,
  auditorPrivateKey: demoPrivateKey("auditor"),
});

const STEPS = [
  "The agent asks to send a status. Case ACAT-1182.",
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
    h("section", "section band", [h("div", "wrap", [walkthrough()])], { id: "flow" }),
    mandateSection(),
    h("section", "section", [h("div", "wrap", [gap(), cadence()])]),
    h("section", "section band", [h("div", "wrap", [developer()])], { id: "check" }),
    h("section", "section", [h("div", "wrap", [pricing()])], { id: "pricing" }),
    h("section", "section band", [h("div", "wrap", [finalCta()])]),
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
  return h("div", "hero-grid", [
    h("div", "hero-copy", [
      h("p", "kicker", ["Agent Action Receipts"]),
      h("h1", "", ["What you approved is what ran."]),
      h("p", "lede", ["Every agent action, with a verifiable receipt."]),
      h("p", "lede", [
        "GatePass records permit, approve, receipt, and revoke as a signed Decision Record anyone can verify.",
      ]),
      h("p", "lede", ["Receipt everything. Interrupt rarely. A hard stop is only for the irreversible call."]),
      h("div", "cta-row", [
        h("a", "btn btn-primary", ["See a real record"], { href: CHECK_URL }),
        h("a", "btn btn-secondary", ["Request access"], { href: "https://signup.usegatepass.com" }),
        copyCheckButton(),
      ]),
    ]),
    recordHost,
  ]);
}

function copyCheckButton(): HTMLButtonElement {
  const button = el("button", { type: "button", class: "btn btn-ghost", id: "copy-check" });
  button.textContent = "Copy the check link";
  button.addEventListener("click", () => {
    const line = `Valid Decision Record. Check the signature: ${CHECK_URL}`;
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
      h("p", "", [`${check.record.caseRef} · ${check.record.tool}`]),
      h("p", "mono", [`Args ${short(check.record.argsHash)}`]),
      h("p", "", [`Approver ${check.record.approverLabel ?? check.record.approverId ?? "Standing policy"}`]),
      h("p", "", ["Signed with a public verification key."]),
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

function walkthrough(): HTMLElement {
  const items: Array<{ title: string; body: string; node: HTMLElement }> = [
    {
      title: "Propose",
      body: "An agent asks to run one tool call, and names the exact arguments.",
      node: callCard(),
    },
    {
      title: "Approve",
      body: "A different person approves that same call. If the requester approves their own call, the verdict is Rejected.",
      node: h("div", "flow-mini", [
        h("p", "flow-mini-k", ["Approver"]),
        h("p", "flow-mini-v", ["A different person"]),
        h("p", "flow-mini-k", ["Bound"]),
        h("p", "flow-mini-v", ["The tool and these arguments"]),
      ]),
    },
    {
      title: "Record",
      body: "GatePass signs a Decision Record. The signature covers the tool and the argument hash.",
      node: h("div", "flow-record-card", [
        h("p", "kicker", ["Decision Record"]),
        h("p", "flow-record-title", ["ACAT-1182"]),
        h("p", "flow-mini-v", ["send_status"]),
        h("p", "mono", ["Argument hash bound"]),
        statusChip("Valid"),
      ]),
    },
    {
      title: "Match",
      body: "The call runs only if what runs matches what was approved. A changed argument fails the check.",
      node: h("div", "flow-contrast", [
        h("p", "", [h("span", "flow-tag flow-tag-ok", ["Approved"]), " pending_at_clearing"]),
        h("p", "", [h("span", "flow-tag flow-tag-bad", ["Changed"]), " settled_at_clearing"]),
        h("p", "flow-contrast-note", ["The argument hash does not match. The verdict is Tampered."]),
      ]),
    },
    {
      title: "Verify",
      body: "Anyone can check the file later, on the web or with one command. One verdict.",
      node: h("div", "flow-verdicts", [
        verdictPill("Valid"),
        verdictPill("Tampered"),
        verdictPill("Revoked"),
        verdictPill("Rejected"),
      ]),
    },
  ];

  const articles = items.map((item, index) => {
    const article = h("article", "flow-step", [
      h("span", "flow-index", [String(index + 1)]),
      h("h3", "", [item.title]),
      h("p", "", [item.body]),
      item.node,
    ]);
    article.id = `flow-step-${index + 1}`;
    return article;
  });

  const controls = h("div", "flow-controls", [], { role: "group", "aria-label": "Walkthrough steps" });
  const buttons = articles.map((article, index) => {
    const button = el("button", { type: "button" });
    button.textContent = items[index]?.title ?? String(index + 1);
    button.addEventListener("click", () => {
      window.clearInterval(flowTimer);
      flowPaused = true;
      showFlow(index);
    });
    controls.append(button);
    return button;
  });
  const play = el("button", { type: "button" });
  play.textContent = reduce ? "Steps stay put" : "Pause";
  play.disabled = reduce;
  play.addEventListener("click", () => {
    flowPaused = !flowPaused;
    play.textContent = flowPaused ? "Play" : "Pause";
    play.setAttribute("aria-pressed", String(!flowPaused));
    if (!flowPaused && !reduce) flowTimer = window.setInterval(nextFlow, 2800);
    if (flowPaused) window.clearInterval(flowTimer);
  });
  controls.append(play);

  const flow = h("div", "flow", articles);
  const root = h("div", "", [
    h("p", "kicker", ["The path"]),
    h("h2", "", ["From the ask to a check anyone can run."], { id: "flow-title" }),
    h("p", "plain", [
      "Five steps. The Decision Record is the middle. A later check returns one word: Valid, Tampered, Revoked, or Rejected.",
    ]),
    flow,
    controls,
    h("p", "note", [
      h("a", "", ["Open the check"], { href: CHECK_URL }),
      " or run ",
      h("span", "mono", ["npx gatepass-verify receipt.json"]),
      ".",
    ]),
  ]);
  root.setAttribute("aria-labelledby", "flow-title");

  let flowIndex = 0;
  let flowPaused = reduce;
  let flowTimer = 0;

  function showFlow(index: number): void {
    flowIndex = index;
    articles.forEach((article, i) => {
      article.classList.toggle("is-on", i === index);
    });
    buttons.forEach((button, i) => {
      if (i === index) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
  }

  function nextFlow(): void {
    if (flowPaused) return;
    showFlow((flowIndex + 1) % articles.length);
  }

  showFlow(2);
  if (!reduce) flowTimer = window.setInterval(nextFlow, 2800);
  return root;
}

function callCard(): HTMLElement {
  return h("div", "flow-call", [
    h("p", "flow-mini-k", ["Tool"]),
    h("p", "flow-call-tool", ["send_status"]),
    h("p", "flow-mini-k", ["Case"]),
    h("p", "flow-mini-v", ["ACAT-1182"]),
    h("p", "flow-mini-k", ["Argument"]),
    h("p", "mono", ["pending_at_clearing"]),
  ]);
}

function verdictPill(word: "Valid" | "Tampered" | "Revoked" | "Rejected"): HTMLElement {
  return h("span", `flow-pill flow-pill-${word.toLowerCase()}`, [word]);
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

function cadence(): HTMLElement {
  const lanes: Array<[string, string]> = [
    ["Silent log", "Reads and drafts leave a record. They do not stop the agent."],
    ["Soft remember", "A reversible write can be confirmed once for that argument shape."],
    ["Hard gate", "Money, delete, and an external send stop for a person. The record binds the exact arguments."],
  ];
  return h("div", "", [
    h("p", "kicker", ["The rule"]),
    h("h2", "", ["Receipt everything. Interrupt rarely."]),
    h("p", "plain", [
      "The public pages today are the signed record and the check. Silent log and soft remember are the product rule, not a count of use.",
    ]),
    h("div", "grid-3", lanes.map(([title, body]) => h("article", "card", [h("h3", "", [title]), h("p", "", [body])]))),
  ]);
}

function developer(): HTMLElement {
  return h("div", "grid-2", [
    h("div", "", [
      h("p", "kicker", ["For builders"]),
      h("h2", "", ["Check a file you already have."]),
      h("p", "plain", [
        "gatepass-verify 0.2.0 is on npm under Apache-2.0. One file in, one verdict per record. The command does not use the network, and it does not sit in front of a tool call.",
      ]),
      h("p", "note", [h("a", "", ["Read the experimental spec"], { href: "/SPEC.md" })]),
    ]),
    h("pre", "code", ["npx gatepass-verify receipt.json"]),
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
      h("a", "btn btn-primary", ["Request access"], { href: "https://signup.usegatepass.com" }),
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
      h("a", "btn btn-primary", ["Request access"], { href: "https://signup.usegatepass.com" }),
      h("a", "btn btn-secondary", ["See a real record"], { href: CHECK_URL }),
    ]),
  ]);
}

function fact(title: string, body: string): HTMLElement {
  return h("article", "card", [h("h3", "", [title]), h("p", "", [body])]);
}

function toast(message: string): void {
  document.querySelector(".toast")?.remove();
  const node = h("div", "toast", [message], { role: "status" });
  document.body.append(node);
  window.setTimeout(() => node.remove(), 2800);
}

function withBadSignature(doc: DecisionRecordDoc): DecisionRecordDoc {
  const last = doc.signature.slice(-1);
  return { ...doc, signature: `${doc.signature.slice(0, -1)}${last === "a" ? "b" : "a"}` };
}

function short(value: string): string {
  if (value.length <= 22) return value;
  return `${value.slice(0, 12)}…${value.slice(-4)}`;
}
