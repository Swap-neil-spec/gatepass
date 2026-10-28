import tierPolicy from "../../../packages/kit/policy/tier.json";
import {
  buildSampleChain,
  tamperReceipt,
  verifyPayload,
  type Receipt,
  type VerificationView,
} from "@gatepass/kit";

const sample = buildSampleChain(tierPolicy);
const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

const shell = h("div", "wrap", [
  h("header", "top", [
    h("div", "brand", [
      h("div", "mark", ["GP"]),
      h("div", "", [h("strong", "", ["GatePass"]), h("span", "", ["Receipt verification"])]),
    ]),
    h("p", "", ["No account. Authorization facts only."]),
  ]),
  h("p", "eyebrow", ["Synthetic sample"]),
  h("h1", "", ["Verify a receipt"]),
  h("p", "lede", [
    "Anyone affected can check the permit, the approver, and the exact action. The client record stays off this page.",
  ]),
  h("div", "toolbar", [
    button("Sample receipt", "solid", "sample"),
    button("Tampered copy", "ghost", "tamper"),
    button("Copy sample JSON", "texty", "copy"),
  ]),
  h("div", "", [], "result"),
  h("form", "paste", [
    h("label", "note", ["Paste a receipt payload"], "paste-label"),
    el("textarea", { id: "payload", spellcheck: "false", "aria-label": "Receipt JSON" }),
    button("Verify paste", "solid", "verify-paste"),
  ]),
  h("footer", "", [
    h("p", "", ["If the log is missing, the gate did not happen."]),
    h("p", "", [
      "This build pins a public synthetic demo key. A green Verified mark means the signature matches that key. It does not mean a live firm sent anything. GatePass is not the broker-dealer.",
    ]),
  ]),
]);

app.append(shell);
const result = shell.querySelector<HTMLElement>("#result");
const payload = shell.querySelector<HTMLTextAreaElement>("#payload");
if (!result || !payload) throw new Error("missing result");

shell.querySelector("[data-action='sample']")?.addEventListener("click", () => show(verifyPayload(sample), sample.focusId));
shell.querySelector("[data-action='tamper']")?.addEventListener("click", () => {
  const second = sample.chain[1];
  if (!second) return;
  show(verifyPayload({ chain: [sample.chain[0], tamperReceipt(second)] }), sample.focusId);
});
shell.querySelector("[data-action='copy']")?.addEventListener("click", () => {
  payload.value = JSON.stringify(sample, null, 2);
  void navigator.clipboard?.writeText(payload.value);
});
shell.querySelector("form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  show(verifyPayload(payload.value.trim()));
});

show(verifyPayload(sample), sample.focusId);

function show(view: VerificationView, focusId?: string): void {
  if (!result) return;
  result.replaceChildren();
  const focus = view.receipts.find((receipt) => receipt.id === focusId) ?? view.receipts.at(-1) ?? null;
  const card = h("article", `card tone-${view.tone}`, []);
  card.append(
    h("div", "card-top", [
      h("div", "", [
        h("div", "kicker", ["GatePass receipt"]),
        h("div", "id", [focus?.id ?? "No receipt shown"]),
      ]),
      stamp(view),
    ]),
    h("div", "banner", [banner(view)]),
    h("h2", "status-title", [view.title]),
    h("p", "detail", [view.detail]),
  );
  if (view.errors.length > 0) {
    card.append(h("p", "errors", [view.errors.join(" · ")]));
  }
  card.append(h("p", "note", [chainCopy(view)]));
  if (focus && view.tone !== "rejected") {
    card.append(facts(focus));
    if (view.receipts.length > 1) card.append(chainList(view, focus.id));
  } else {
    card.append(
      h("p", "note", [
        "Claimed fields stay hidden until the signature checks. A failed payload is not a receipt.",
      ]),
    );
  }
  result.append(card);
  const live = card.querySelector(".status-title");
  live?.setAttribute("role", "status");
}

function facts(receipt: Receipt): HTMLElement {
  const groups: Array<[string, Array<[string, string]>]> = [
    [
      "Who",
      [
        ["Firm", receipt.firmLabel],
        ["Agent", `${receipt.agentId} · ${receipt.agentRole} · ${receipt.agentVersion}`],
        ["Permit", receipt.permitId],
        ["Permit expires", formatEt(receipt.permitExpiresAt)],
      ],
    ],
    [
      "Action",
      [
        ["Action", receipt.action],
        ["Case", receipt.caseRef],
        ["Result", resultLabel(receipt.result)],
        ["Recorded", formatEt(receipt.executedAt)],
      ],
    ],
    [
      "Approval",
      [
        ["Basis", basisLabel(receipt.basis)],
        ["Approver", receipt.approverLabel ?? "None"],
        ["Decided", receipt.decidedAt ? formatEt(receipt.decidedAt) : "None"],
      ],
    ],
    [
      "Proof",
      [
        ["Args hash", receipt.argsHash],
        ["Action hash", receipt.actionHash],
        ["Permit hash", receipt.permitHash],
        ["Previous", receipt.prevHash ?? "None. Chain starts here."],
        ["Payload hash", receipt.payloadHash],
        ["Signer", receipt.publicKey],
      ],
    ],
  ];
  const root = h("div", "facts", []);
  for (const [title, rows] of groups) {
    const group = h("section", "group", [h("h2", "", [title])]);
    const list = el("dl");
    for (const [label, value] of rows) {
      list.append(h("div", "fact", [h("dt", "", [label]), h("dd", "", [value])]));
    }
    group.append(list);
    root.append(group);
  }
  root.append(
    h("p", "note", [
      "Arguments are not on this page. The hash is. A message body, a client name, and an account number are not authorization facts.",
    ]),
  );
  return root;
}

function chainList(view: VerificationView, current: string): HTMLElement {
  const list = h("div", "chain", []);
  view.receipts.forEach((receipt, index) => {
    const item = el("button", { type: "button" });
    if (receipt.id === current) item.setAttribute("aria-current", "true");
    item.append(
      document.createTextNode(`${index + 1}. ${receipt.action}`),
      h("span", "", [resultLabel(receipt.result)]),
    );
    item.addEventListener("click", () => show(view, receipt.id));
    list.append(item);
  });
  return list;
}

function stamp(view: VerificationView): HTMLElement {
  const word = view.tone === "verified" ? "Verified" : view.tone === "unknown_issuer" ? "Unknown issuer" : "Not verified";
  return h("div", "stamp", [h("b", "", [word])]);
}

function banner(view: VerificationView): string {
  if (view.tone === "rejected") return "Check failed. Do not rely on this payload.";
  if (view.tone === "unknown_issuer") return "Valid signature. Issuer is not pinned in this build.";
  return view.synthetic ? "Synthetic data. Pinned demo key." : "Pinned demo key. Still a demo artifact.";
}

function chainCopy(view: VerificationView): string {
  if (view.tone === "rejected") return "No link is treated as intact after a failed check.";
  if (view.chain === "anchored") return `${view.receipts.length} receipts. Chain anchored. Links intact.`;
  if (view.chain === "partial") return "Previous receipt is not in this payload, so the link was not re-checked.";
  if (view.chain === "single") return "One receipt. No earlier link to check.";
  return "Chain check failed.";
}

function resultLabel(result: Receipt["result"]): string {
  const labels: Record<Receipt["result"], string> = {
    recorded: "Recorded",
    would_have_sent: "Would have sent",
    would_have_closed: "Would have closed",
    denied: "Denied",
    escalated: "Escalated",
    revoked: "Revoked",
    executed: "Executed",
  };
  return labels[result];
}

function basisLabel(basis: Receipt["basis"]): string {
  const labels: Record<Receipt["basis"], string> = {
    standing_policy: "Standing policy",
    approval: "Human approval",
    revocation: "Revocation",
    policy: "Policy",
  };
  return labels[basis];
}

function formatEt(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/New_York",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).format(new Date(iso));
}

function button(label: string, kind: string, action: string): HTMLButtonElement {
  const node = el("button", { type: action === "verify-paste" ? "submit" : "button", class: kind, "data-action": action });
  node.textContent = label;
  return node;
}

function h(tag: string, className: string, children: Array<Node | string>, id?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (id) node.id = id;
  for (const child of children) node.append(child instanceof Node ? child : document.createTextNode(child));
  return node;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
