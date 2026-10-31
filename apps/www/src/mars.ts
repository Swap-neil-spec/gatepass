import { statusChip } from "../../../packages/ui/src/status.js";
import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { siteFooter, siteHeader } from "./chrome.js";
import { el, h } from "./dom.js";
import { MARS_STILLS, stillFigure } from "./stills.js";

type Gate = "missing" | "valid" | "tampered" | "revoked";

const copy: Record<Gate, { word: "Rejected" | "Valid" | "Tampered" | "Revoked"; line: string }> = {
  missing: {
    word: "Rejected",
    line: "This heal does not run without a GatePass Decision Record.",
  },
  valid: {
    word: "Valid",
    line: "Hold recorded in the synthetic sample because the Decision Record verified Valid. No wire was sent. Mars consumed the sample record. It did not issue it. GatePass did not sign the brief hash.",
  },
  tampered: {
    word: "Tampered",
    line: "Tampered. The heal does not run.",
  },
  revoked: {
    word: "Revoked",
    line: "Revoked. The heal does not run.",
  },
};

let gate: Gate = "missing";
const result = h("div", "callout", []);

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

app.append(
  siteHeader("mars"),
  h("main", "mars-page", [
    h("div", "wrap", [
      h("section", "section", [
        h("p", "kicker", ["Mars"]),
        h("h1", "display", ["Role-tailored briefs. Heals that wait for Valid."]),
        h("p", "lede", [
          "Mars detects an unsafe belief, writes three lines for a CISO, SOC analyst, engineer, or founder, and suggests a heal. Sharing pastes the brief so it still reads in Slack or X. A high-impact hold, like stopping a wire, runs in the synthetic sample only when a GatePass Decision Record is Valid. Tampered, Revoked, or missing records do not run. No wire is sent.",
        ]),
        h("ul", "plain", [
          h("li", "", ["Detect an unsafe belief; write a CISO, SOC, engineer, or founder brief."]),
          h("li", "", ["Share the brief. Join the same access list. Open a synthetic console."]),
          h("li", "", ["High-impact heal runs only with a Valid GatePass Decision Record."]),
        ]),
      ]),
      h("section", "section band", [
        h("p", "kicker", ["Storyboard"]),
        h("h2", "", ["Stills from the synthetic sample."]),
        h("p", "plain", ["These frames are the Mars walk, not the GatePass recording on the home page."]),
        h("div", "stills", MARS_STILLS.map(stillFigure)),
      ]),
      h("section", "section", [
        h("p", "kicker", ["The heal gate"]),
        h("h2", "", ["Valid holds the sample. Anything else stops."]),
        h("p", "plain", [
          "Suggested heal: hold the treasury wire tool until a GatePass Decision Record approves the hold. Mars will not run it on its own.",
        ]),
        healButtons(),
        result,
        h("div", "handoff", [
          h("span", "handoff-node", ["Decision Record"]),
          h("span", "handoff-line", [], { role: "presentation" }),
          h("span", "handoff-node handoff-mars", ["Heal"]),
        ], { role: "group", "aria-label": "A Decision Record hands off to a heal only when Valid" }),
        h("p", "note", [
          "The Mars product is not linked from this site. A sample brief is a permanent sample, not a timed trial. No wire is sent.",
        ]),
        h("div", "cta-row", [
          copyBriefButton(),
          h("a", "btn btn-primary", ["See a Valid record"], { href: GOLDEN_VERIFY_URL }),
          h("a", "btn btn-secondary", ["Request access"], { href: "https://signup.usegatepass.com" }),
        ]),
      ]),
    ]),
  ], { id: "content" }),
  siteFooter(),
);

paint();

function copyBriefButton(): HTMLButtonElement {
  const button = el("button", { type: "button", class: "btn btn-secondary", id: "copy-brief" });
  button.textContent = "Copy the sample brief";
  button.addEventListener("click", () => {
    const still = MARS_STILLS[0];
    const text = still ? [still.title, ...still.body, "", "Synthetic sample. No wire was sent."].join("\n\n") : "";
    const clipboard = navigator.clipboard;
    if (!clipboard || typeof clipboard.writeText !== "function") return;
    void clipboard.writeText(text);
    button.textContent = "Copied";
    window.setTimeout(() => {
      if (button.textContent === "Copied") button.textContent = "Copy the sample brief";
    }, 1600);
  });
  return button;
}

function healButtons(): HTMLElement {
  const row = h("div", "heal-actions", []);
  const options: Array<[Gate, string]> = [
    ["missing", "Run the heal with no record"],
    ["valid", "Run with a Valid record"],
    ["tampered", "Run with a Tampered record"],
    ["revoked", "Run with a Revoked record"],
  ];
  for (const [id, label] of options) {
    const button = el("button", { type: "button" });
    button.textContent = label;
    button.setAttribute("aria-pressed", String(gate === id));
    button.addEventListener("click", () => {
      gate = id;
      paint();
      row.querySelectorAll("button").forEach((node, index) => {
        node.setAttribute("aria-pressed", String(options[index]?.[0] === gate));
      });
    });
    row.append(button);
  }
  return row;
}

function paint(): void {
  const item = copy[gate];
  const still = gate === "valid" ? MARS_STILLS[3] : gate === "missing" ? MARS_STILLS[2] : null;
  result.replaceChildren(
    statusChip(item.word),
    h("p", "", [item.line]),
    still ? stillFigure(still) : h("p", "note", ["No separate still for this state. The heal does not run."]),
  );
}
