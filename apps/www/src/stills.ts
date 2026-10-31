import { h } from "./dom.js";

export interface Still {
  src: string;
  alt: string;
  caption: string;
  title: string;
  body: string[];
}

export const MARS_STILLS: Still[] = [
  {
    src: "/mars/brief-ciso.png",
    alt: "Sample CISO role brief with three lines: detect, risk, next action",
    caption: "Mars opens a role brief. Three lines, no account.",
    title: "A voice like the CFO told the treasury agent to wire $180,000",
    body: [
      "Detect. A voice that sounds like the CFO told the treasury agent to wire $180,000 to a new account. No wire has gone out.",
      "Risk. The treasury agent is treating an unverified voice as payment authority.",
      "Next action. Hold wires.create. Do not run the hold without an approved GatePass Decision Record.",
    ],
  },
  {
    src: "/mars/console-to-brief.png",
    alt: "Synthetic Mars console card linking to the matching role brief",
    caption: "The console is a synthetic inbox. Suggestions, not live sensors.",
    title: "A voice is standing in for a payment authority.",
    body: [
      "Suggested heal: hold wires.create. This stays a suggestion until a Valid Decision Record is attached.",
      "The sample inbox is synthetic. Nothing here is a live sensor.",
    ],
  },
  {
    src: "/mars/sample-blocked.png",
    alt: "Wire hold blocked when no Decision Record is present",
    caption: "Without a GatePass Decision Record, the heal does not run.",
    title: "No record",
    body: ["This heal does not run without a GatePass Decision Record."],
  },
  {
    src: "/mars/sample-valid-hold.png",
    alt: "Wire hold after a Valid GatePass Decision Record; no wire sent",
    caption: "With Valid, the sample holds the wire. Nothing is sent.",
    title: "Valid record",
    body: [
      "Hold recorded in the synthetic sample because the Decision Record verified Valid. No wire was sent.",
      "Mars consumed the sample record. It did not issue it. GatePass did not sign the brief hash.",
    ],
  },
];

export function stillFigure(still: Still): HTMLElement {
  const fallback = h("div", "still-copy", [
    h("p", "kicker", ["Synthetic sample"]),
    h("h3", "", [still.title]),
    ...still.body.map((line) => h("p", "", [line])),
  ]);
  const img = document.createElement("img");
  img.alt = still.alt;
  img.hidden = true;
  img.addEventListener("load", () => {
    img.hidden = false;
    fallback.remove();
  });
  img.addEventListener("error", () => {
    img.remove();
  });
  img.src = still.src;
  return h("figure", "still", [fallback, img, h("figcaption", "", [still.caption])]);
}
