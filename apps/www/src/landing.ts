import { actionHash, canonical, digest, verifyDecisionRecord, type DecisionRecordDoc } from "@gatepass/kit";
import { inView } from "motion";
import { animate } from "motion/mini";
import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { DESIGN_PARTNER_PLACEHOLDER_URL } from "../../signup/src/partners.js";
import { EARLY_ACCESS } from "../../signup/src/pricing.js";
import { statusChip } from "../../../packages/ui/src/status.js";
import { applyTheme, initTheme } from "../../../packages/ui/src/theme.js";
import "./chrome.js";
import { el, h } from "./dom.js";
import { wantsGraph } from "./mandate/model.js";
import { mountMandate } from "./mandate/mount.js";

const CHECK_URL = GOLDEN_VERIFY_URL;
const APPROVED_ARGS = { caseRef: "ACAT-1182", template: "pending_at_clearing" };
const CHANGED_ARGS = { caseRef: "ACAT-1182", template: "settled_at_clearing" };
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const CLI_VALID = `receipt.json
[1] Valid  gatepass  dr_acat_1182
    Decision record passed the checks that were present.
    pass  id  dr_acat_1182
    pass  signature  Ed25519 signature matches the public key on the record
    skip  pinned_key  no pinned key supplied. The signature check uses the key on the record.
    pass  tool  send_status
    pass  argsHash  approved and executed argsHash match
    skip  resolvedPathHash  resolvedPathHash was not in the record
    skip  toolDefinitionHash  toolDefinitionHash was not in the record
    pass  preimage  approved.argsHash matches the stored hash
    pass  preimage  executed.argsHash matches the stored hash
    skip  mandate  no mandate block was present
    skip  chain  no chain block was present, so a missing tail cannot be seen
    skip  witness  no outside witness checkpoint was supplied, so a cut tail or a replayed head is not visible
1 records, 1 valid`;
const CLI_TAMPERED = `receipt-tampered.json
[1] Tampered  gatepass  dr_acat_1182
    Decision record signature, hash, or witness head does not match.
    pass  id  dr_acat_1182
    pass  signature  Ed25519 signature matches the public key on the record
    skip  pinned_key  no pinned key supplied. The signature check uses the key on the record.
    pass  tool  send_status
    fail  argsHash  approved argsHash and executed argsHash differ
    skip  resolvedPathHash  resolvedPathHash was not in the record
    skip  toolDefinitionHash  toolDefinitionHash was not in the record
    pass  preimage  approved.argsHash matches the stored hash
    pass  preimage  executed.argsHash matches the stored hash
    skip  mandate  no mandate block was present
    skip  chain  no chain block was present, so a missing tail cannot be seen
    skip  witness  no outside witness checkpoint was supplied, so a cut tail or a replayed head is not visible
1 records, 0 valid`;

const below = document.querySelector<HTMLElement>("#below");
if (!below) throw new Error("missing page");

bindTheme();
bindCopies();
bindLiveCheck();

try {
const sections = [
  h("section", "section band", [h("div", "wrap", [walkthrough()])], { id: "flow" }),
  h("section", "section", [h("div", "wrap", [features()])], { id: "features" }),
  h("section", "section band", [h("div", "wrap", [recordSection()])], { id: "record" }),
  h("section", "section band", [h("div", "wrap", [verdicts()])], { id: "verdicts" }),
  h("section", "section", [h("div", "wrap", [gap(), cadence()])]),
  h("section", "section band", [h("div", "wrap", [developer()])], { id: "check" }),
  h("section", "section", [h("div", "wrap", [pricing()])], { id: "pricing" }),
  h("section", "section final-band", [h("div", "wrap", [finalCta()])]),
];
if (wantsGraph(new URLSearchParams(location.search).get("view"))) sections.splice(4, 0, mandateSection());
below.append(...sections);

if (wantsGraph(new URLSearchParams(location.search).get("view"))) {
  document.getElementById("mandate")?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
}
if (!reduce) revealBelow();
} catch (error) {
  console.error(error);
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

function publishedRecord(): DecisionRecordDoc {
  const raw = CHECK_URL.split("#gp=")[1] ?? "";
  const json = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(json) as DecisionRecordDoc;
}

function bindTheme(): void {
  initTheme();
  const paint = (button: HTMLButtonElement) => {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    button.setAttribute("aria-pressed", String(dark));
    button.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
  };
  document.querySelectorAll<HTMLButtonElement>(".theme-toggle").forEach((button) => {
    paint(button);
    button.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("gp-theme", next);
      } catch {
        /* The toggle still applies for this view. */
      }
      applyTheme(next);
      document.querySelectorAll<HTMLButtonElement>(".theme-toggle").forEach(paint);
    });
  });
}

function bindCopies(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach((button) => {
    button.addEventListener("click", () => {
      const text = button.getAttribute("data-copy") ?? "";
      const label = button.dataset.label ?? button.textContent ?? "Copy";
      button.dataset.label = label;
      const done = () => {
        button.textContent = "Copied";
        window.setTimeout(() => {
          button.textContent = label;
        }, 1600);
      };
      const clipboard = navigator.clipboard;
      if (!clipboard || typeof clipboard.writeText !== "function") {
        const area = document.createElement("textarea");
        area.value = text;
        document.body.append(area);
        area.select();
        document.execCommand("copy");
        area.remove();
        done();
        return;
      }
      void clipboard.writeText(text).then(done, () => toast("Could not copy from this browser."));
    });
  });
}

function bindLiveCheck(): void {
  const doc = publishedRecord();
  const check = verifyDecisionRecord(doc);
  const approved = digest(canonical(APPROVED_ARGS));
  const status = document.querySelector<HTMLElement>("#live-status");
  const validStep = document.querySelector<HTMLElement>("#live-steps [data-step='valid']");
  const line = document.querySelector<HTMLElement>("#live-line");
  const arg = document.querySelector<HTMLElement>("#live-arg");
  const hash = document.querySelector<HTMLElement>("#live-hash");
  const note = document.querySelector<HTMLElement>("#live-note");
  const button = document.querySelector<HTMLButtonElement>("#tamper");
  if (!status || !line || !arg || !hash || !note || !button) return;
  if (!check.ok || approved !== doc.argsHash) {
    status.textContent = "Tampered";
    status.className = "flow-pill flow-pill-tampered";
    line.textContent = "The published record did not check as Valid.";
    return;
  }
  hash.textContent = doc.argsHash;
  let broken = false;
  const paint = () => {
    const args = broken ? CHANGED_ARGS : APPROVED_ARGS;
    const next = digest(canonical(args));
    arg.textContent = args.template;
    hash.textContent = next;
    const match = next === doc.argsHash;
    status.textContent = match ? "Valid" : "Tampered";
    status.className = match ? "flow-pill flow-pill-valid" : "flow-pill flow-pill-tampered";
    validStep?.classList.toggle("is-bad", !match);
    validStep?.classList.toggle("is-on", match);
    const stepLabel = validStep?.querySelector(".chain-label");
    if (stepLabel) stepLabel.textContent = match ? "Valid" : "Tampered";
    line.textContent = match
      ? "The signature matches. The arguments are bound."
      : "Tampered. The argument hash does not match the approved record.";
    note.textContent = "Signed with a public verification key.";
    button.textContent = broken ? "Restore" : "Tamper it";
  };
  button.addEventListener("click", () => {
    broken = !broken;
    paint();
  });
  if (reduce) return;
  const beats = [
    "The agent asks to send a status. Case ACAT-1182.",
    "A different person approves this exact call.",
    "GatePass signs the Decision Record.",
    "The signature matches. The arguments are bound.",
  ];
  beats.forEach((text, index) => {
    window.setTimeout(() => {
      if (!broken) line.textContent = text;
    }, 450 * index);
  });
}

function revealBelow(): void {
  const nodes = new Set<HTMLElement>();
  below?.querySelectorAll<HTMLElement>("section").forEach((section) => {
    if (section.id === "flow") {
      section.querySelectorAll<HTMLElement>(".how-step").forEach((step) => nodes.add(step));
      return;
    }
    nodes.add(section);
  });
  nodes.forEach((node) => {
    node.classList.add("reveal");
    inView(node, () => {
      void animate(node, { opacity: [0, 1], transform: ["translateY(16px)", "translateY(0)"] }, { duration: 0.5 });
      window.setTimeout(() => node.classList.remove("reveal"), 600);
    }, { amount: 0.2 });
  });
}

function walkthrough(): HTMLElement {
  const steps: Array<{ verb: string; rest: string; body: string; panel: HTMLElement }> = [
    {
      verb: "Propose",
      rest: " the exact call.",
      body: "An agent asks to run one tool call, and names the exact arguments.",
      panel: callCard(),
    },
    {
      verb: "Approve",
      rest: " that same call.",
      body: "A different person approves that same call. If the requester approves their own call, the verdict is Rejected.",
      panel: h("div", "flow-mini", [
        h("p", "flow-mini-k", ["Approver"]),
        h("p", "flow-mini-v", ["A different person"]),
        h("p", "flow-mini-k", ["Bound"]),
        h("p", "flow-mini-v", ["The tool and these arguments"]),
      ]),
    },
    {
      verb: "Record",
      rest: " the signature.",
      body: "GatePass signs a Decision Record. The signature covers the tool and the argument hash.",
      panel: h("div", "flow-record-card", [
        h("p", "kicker", ["Decision Record"]),
        h("p", "flow-record-title", ["ACAT-1182"]),
        h("p", "flow-mini-v", ["send_status"]),
        h("p", "mono", ["Argument hash bound"]),
        statusChip("Valid"),
      ]),
    },
    {
      verb: "Match",
      rest: " what ran.",
      body: "The call runs only if what runs matches what was approved. A changed argument fails the check.",
      panel: h("div", "flow-contrast", [
        h("p", "", [h("span", "flow-tag flow-tag-ok", ["Approved"]), " pending_at_clearing"]),
        h("p", "", [h("span", "flow-tag flow-tag-bad", ["Changed"]), " settled_at_clearing"]),
        h("p", "flow-contrast-note", ["The argument hash does not match. The verdict is Tampered."]),
      ]),
    },
    {
      verb: "Verify",
      rest: " the file later.",
      body: "Anyone can check the file later, on the web or with one command. One verdict.",
      panel: h("div", "flow-verdicts", [
        verdictPill("Valid"),
        verdictPill("Tampered"),
        verdictPill("Revoked"),
        verdictPill("Rejected"),
      ]),
    },
  ];
  const list = h("div", "how-list", steps.map((step, index) =>
    h("article", "how-step", [
      h("div", "how-copy", [
        h("p", "kicker", [String(index + 1).padStart(2, "0")]),
        h("h3", "", [h("span", "verb", [step.verb]), step.rest]),
        h("p", "", [step.body]),
      ]),
      h("div", "how-panel", [step.panel]),
    ]),
  ));
  const root = h("div", "", [
    h("p", "kicker", ["How GatePass works"]),
    h("h2", "", ["From the ask to a check anyone can run."], { id: "flow-title" }),
    h("p", "plain how-intro", [
      "Five steps. The Decision Record is the middle. The record check returns Valid, Tampered, Revoked, or Rejected. Rejected means the requester approved their own call.",
    ]),
    list,
    h("p", "note", [
      h("a", "", ["Open the check"], { href: CHECK_URL }),
      " or run ",
      h("span", "mono", ["npx gatepass-verify receipt.json"]),
      ". ",
      h("a", "", ["Download receipt.json"], { href: "/receipt.json" }),
      ".",
    ]),
  ]);
  root.setAttribute("aria-labelledby", "flow-title");
  return root;
}

function features(): HTMLElement {
  const rows: Array<[string, string]> = [
    ["Bound to the exact arguments.", "The signature covers the tool and the argument hash. Change one character and the check fails."],
    ["Signed with a public key.", "The key is on the record. Anyone can check the signature without an account."],
    ["Checkable offline.", "gatepass-verify reads a local file. That check does not use the network."],
    ["Works with any tool call.", "The record names the tool and the arguments. It is not tied to one product."],
  ];
  return h("div", "", [
    h("p", "kicker", ["The record"]),
    h("h2", "", ["What you can check."]),
    h("div", "feature-grid", rows.map(([title, body]) =>
      h("article", "feature", [h("h3", "", [title]), h("p", "", [body])]),
    )),
  ]);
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
      "A hard stop only for the irreversible call. The public pages today are the signed record and the check. Silent log and soft remember are the product rule, not a count of use.",
    ]),
    h("div", "grid-3", lanes.map(([title, body]) => h("article", "card", [h("h3", "", [title]), h("p", "", [body])]))),
  ]);
}

function recordSection(): HTMLElement {
  const doc = publishedRecord();
  const hash = el("p", { class: "mono", id: "play-hash" });
  const action = el("p", { class: "mono", id: "play-action" });
  const caption = el("p", { id: "play-caption" });
  const input = el("input", { id: "play-arg", value: "pending_at_clearing", maxlength: "64" });
  input.setAttribute("aria-label", "Argument");
  const paint = () => {
    const args = { caseRef: "ACAT-1182", template: input.value };
    const next = digest(canonical(args));
    const bound = actionHash({
      firmId: doc.firmId,
      agentId: doc.agentId,
      permitId: doc.permitId,
      tool: doc.tool,
      args,
    });
    hash.textContent = next;
    action.textContent = bound;
    const match = next === doc.argsHash;
    caption.textContent = match ? "Matches the approved record: Valid" : "Does not match: Tampered";
  };
  input.addEventListener("input", paint);
  paint();
  return h("div", "grid-2", [
    h("div", "", [
      h("p", "kicker", ["02 / The record"]),
      h("h2", "", ["One record. Everything it binds."]),
      h("p", "lede", [
        "The signature covers the firm, the agent, the permit, the tool, and the arguments. Change one character and the check fails.",
      ]),
      h("p", "note", [h("a", "", ["See the full record graph"], { href: "/?view=graph" })]),
    ]),
    h("div", "receipt-card", [
      h("p", "flow-mini-k", ["Tool"]),
      h("p", "mono", [doc.tool]),
      h("p", "flow-mini-k", ["Argument"]),
      input,
      h("p", "flow-mini-k", ["Argument hash"]),
      hash,
      h("p", "flow-mini-k", ["Action hash"]),
      action,
      caption,
    ]),
  ]);
}

function verdicts(): HTMLElement {
  const rows: Array<[string, string, string]> = [
    ["Valid", "valid", "The signature holds and the arguments match what was approved."],
    ["Tampered", "tampered", "Something changed after approval. The hash or the signature no longer matches."],
    ["Revoked", "revoked", "The approval was withdrawn."],
    ["Rejected", "rejected", "The approval broke a rule, such as a person approving their own call."],
  ];
  return h("div", "", [
    h("p", "kicker", ["03 / The verdicts"]),
    h("h2", "", ["Four verdicts. No gray area."]),
    h("div", "verdict-grid", rows.map(([word, tone, body]) =>
      h("article", `card verdict-card verdict-${tone}`, [
        h("h3", "verdict-word", [word]),
        h("p", "", [body]),
      ]),
    )),
  ]);
}

function terminal(text: string, word?: string, tone?: string): HTMLElement {
  const pre = el("pre", { class: "terminal" });
  if (!word || !tone || !text.includes(word)) {
    pre.textContent = text;
    return pre;
  }
  const [before, after] = text.split(word);
  pre.append(before ?? "");
  const mark = el("span", { class: `tone-${tone}` });
  mark.textContent = word;
  pre.append(mark, after ?? "");
  return pre;
}

function promptLine(command: string): HTMLElement {
  const pre = el("pre", { class: "terminal" });
  const prompt = el("span", { class: "prompt" });
  prompt.textContent = "$ ";
  pre.append(prompt, command);
  return pre;
}

function developer(): HTMLElement {
  const panels = [
    h("div", "dev-panel", [
      promptLine("npx gatepass-verify receipt.json"),
      h("p", "note", [
        h("a", "", ["Download receipt.json"], { href: "/receipt.json" }),
        " · ",
        h("a", "", ["Download receipt-tampered.json"], { href: "/receipt-tampered.json" }),
      ]),
    ], { id: "dev-command", role: "tabpanel" }),
    h("div", "dev-panel", [
      terminal(
        `{\n  "tool": "send_status",\n  "caseRef": "ACAT-1182",\n  "argsHash": "${digest(canonical(APPROVED_ARGS))}",\n  "actionHash": "${actionHash({ firmId: publishedRecord().firmId, agentId: publishedRecord().agentId, permitId: publishedRecord().permitId, tool: publishedRecord().tool, args: APPROVED_ARGS })}"\n}`,
      ),
    ], { id: "dev-record", role: "tabpanel", hidden: "hidden" }),
    h("div", "dev-panel", [
      terminal(CLI_VALID, "Valid", "valid"),
      terminal(CLI_TAMPERED, "Tampered", "tampered"),
    ], { id: "dev-output", role: "tabpanel", hidden: "hidden" }),
  ];
  const tabs = h("div", "dev-tabs", [], { role: "tablist", "aria-label": "Checker" });
  ["Command", "Record", "Output"].forEach((label, index) => {
    const tab = el("button", { type: "button", role: "tab", id: `dev-tab-${index}` });
    tab.textContent = label;
    tab.setAttribute("aria-controls", ["dev-command", "dev-record", "dev-output"][index] ?? "");
    if (index === 0) tab.setAttribute("aria-selected", "true");
    else tab.setAttribute("aria-selected", "false");
    tab.addEventListener("click", () => show(index));
    tabs.append(tab);
  });
  function show(index: number): void {
    tabs.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
    });
    panels.forEach((panel, i) => {
      if (i === index) panel.removeAttribute("hidden");
      else panel.setAttribute("hidden", "hidden");
    });
  }
  return h("div", "", [
    h("p", "kicker", ["05 / For engineers"]),
    h("h2", "", ["Check any record in one command."]),
    h("p", "plain", [
      "gatepass-verify 0.2.0 reads one local file and prints valid, tampered, revoked, widened, expired, or malformed. The output tab is the verbatim result on receipt.json, then on receipt-tampered.json. The record check on this page returns Valid, Tampered, Revoked, or Rejected. Rejected means the requester approved their own call. The CLI does not print Rejected.",
    ]),
    tabs,
    ...panels,
    h("div", "cta-row", [
      h("a", "btn btn-primary", ["Open the verifier"], { href: CHECK_URL }),
      h("a", "btn btn-secondary", ["View on npm"], { href: "https://www.npmjs.com/package/gatepass-verify" }),
    ]),
    h("p", "note", ["npm 0.2.0. Apache-2.0."]),
  ]);
}

function pricing(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", ["Early access"]),
    h("h2", "", ["Pricing for design partners."]),
    h("p", "plain", ["Nothing is billed on this page."]),
    h("div", "grid-3", EARLY_ACCESS.tiers.map((tier) => priceCard(tier.name, tier.price, tier.detail))),
    h("p", "plain", [EARLY_ACCESS.recordkeeping]),
    h("p", "plain", ["Design partners are not charged for 90 days, then a founder price. This page does not sign anyone."]),
    h("div", "cta-row", [
      h("a", "btn btn-primary", ["Request access"], { href: "https://signup.usegatepass.com" }),
      h("a", "btn btn-secondary", ["Book a design partner slot"], {
        href: DESIGN_PARTNER_PLACEHOLDER_URL,
        rel: "nofollow noopener noreferrer",
      }),
      h("a", "text-link", ["Read the early access page"], { href: "/early-access/" }),
    ]),
    h("p", "note", [EARLY_ACCESS.placeholder]),
  ]);
}

function priceCard(name: string, price: string, detail: string): HTMLElement {
  return h("article", "card price", [
    h("p", "kicker", ["Early access"]),
    h("strong", "", [name]),
    h("p", "figure", [price]),
    h("p", "", [detail.replace(/^Hypothesis:\s*/, "")]),
    h("a", "btn btn-primary", ["Request access"], { href: "https://signup.usegatepass.com" }),
  ]);
}

function finalCta(): HTMLElement {
  return h("div", "final-cta", [
    h("h2", "", ["Check a record yourself."]),
    h("p", "lede", ["Paste a Decision Record and get a verdict. No account."]),
    h("div", "cta-row", [
      h("a", "btn btn-primary", ["Open the verifier"], { href: CHECK_URL }),
      h("a", "btn btn-secondary", ["Request access"], { href: "https://signup.usegatepass.com" }),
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
