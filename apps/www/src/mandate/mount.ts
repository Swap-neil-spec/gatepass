import { statusChip } from "../../../../packages/ui/src/status.js";
import { el, h } from "../dom.js";
import "./stage.css";
import {
  EMPTY_LEDE,
  ISSUER_BLOCKED,
  STORAGE_KEY,
  THEME_IDS,
  THEME_NAME,
  THEME_SHORT,
  canonicalShareUrl,
  effectiveMotion,
  errorGraph,
  graphFromHash,
  graphViewUrl,
  kindLabel,
  loadPrefs,
  placeGraph,
  prefsForTheme,
  serializePrefs,
  withTeachingTamper,
  type DensityId,
  type LayoutId,
  type MandateGraph,
  type MandateNode,
  type MandatePrefs,
  type MotionId,
  type SurfaceId,
  type ThemeId,
} from "./model.js";
import { SAMPLE_IDS, SAMPLE_LABEL, ensureRegistry, sampleGraph, type SampleId } from "./samples.js";

export interface MandateHandle {
  setGraph(graph: MandateGraph): void;
  destroy(): void;
}

export function mountMandate(
  host: HTMLElement,
  options: {
    context: "apex" | "verify";
    graph?: MandateGraph;
    shareOrigin: string;
    sharePath: string;
    accessHref?: string;
    onOpenSample?: () => void;
    onRetry?: () => void;
  },
): MandateHandle {
  ensureRegistry();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const view = new URLSearchParams(location.search).get("view");
  let prefs = loadPrefs({
    stored: readStored(),
    view,
    context: options.context,
  });
  let incoming = options.graph ?? null;
  let sampleId: SampleId = "acat";
  let payloadMode = false;
  let payloadGraph: MandateGraph | null = null;
  if (!incoming && location.hash.startsWith("#gp=")) {
    payloadGraph = graphFromHash(location.hash) ?? errorGraph(
      "This link cannot be read",
      "This link does not contain a record this page can read. Paste a Decision Record or open a #gp= link.",
    );
    payloadMode = true;
  }
  let teaching = false;
  let selectedId: string | null = null;
  let query = "";
  let listOnly = false;
  let blocked = false;
  let scrub = 0;
  let dead = false;
  const pan = { x: 16, y: 16, k: 1 };
  let fitKey = "";

  const onKey = (event: KeyboardEvent): void => {
    if (dead || !host.isConnected) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      host.querySelector<HTMLInputElement>("#mandate-search")?.focus();
    }
  };
  document.addEventListener("keydown", onKey);

  function source(): MandateGraph {
    if (incoming) return incoming;
    if (payloadMode && payloadGraph) return payloadGraph;
    return sampleGraph(sampleId);
  }

  function shown(): MandateGraph {
    return withTeachingTamper(source(), teaching);
  }

  function render(): void {
    if (dead) return;
    const graph = shown();
    const motion = effectiveMotion(prefs.motion, reduced);
    const placement = placeGraph(graph, prefs);
    const frames = frameOrder(graph.nodes);
    if (scrub >= frames.length) scrub = 0;
    const active = selectedId ? graph.nodes.find((node) => node.id === selectedId) ?? null : null;
    const root = el("div", { class: "mandate", id: "mandate-root" });
    root.dataset.theme = prefs.theme;
    root.dataset.surface = prefs.surface;
    root.dataset.motion = motion;
    root.dataset.layout = prefs.layout;
    root.dataset.state = graph.state;
    root.dataset.measured = placement.nodes.every((node) => node.w > 0 && node.h > 0 && node.visibility === "visible") ? "true" : "false";
    if (listOnly) root.classList.add("is-list");
    root.append(
      header(graph),
      toolbar(graph),
      legend(),
      blocked ? blockedPanel() : h("div", ""),
      body(graph, placement, frames, active, motion),
    );
    root.addEventListener("keydown", onArrows);
    host.replaceChildren(root);
    const key = `${graph.id}:${prefs.layout}:${prefs.density}:${placement.width}x${placement.height}`;
    const wrap = host.querySelector<HTMLElement>(".mandate-canvas-wrap");
    if (wrap && placement.width > 0 && fitKey !== key && wrap.clientWidth > 40) {
      fitKey = key;
      const k = Math.min(1, (wrap.clientWidth - 32) / placement.width, (wrap.clientHeight - 32) / placement.height);
      pan.k = Math.max(0.45, Number.isFinite(k) ? k : 1);
      pan.x = 12;
      pan.y = 12;
    }
    applyPan();
    bindCanvas(graph);
  }

  function header(graph: MandateGraph): HTMLElement {
    const badge = graph.synthetic ? h("p", "mandate-badge", ["Sample"]) : h("p", "");
    return h("div", "mandate-head", [
      h("p", "kicker", [THEME_NAME[prefs.theme]]),
      h("h2", "", ["Agent, then action, then approval, then the record."], { id: "mandate-title", tabindex: "-1" }),
      h("p", "mandate-lede", [graph.lede || "The chain follows the mandate."]),
      badge,
    ]);
  }

  function toolbar(graph: MandateGraph): HTMLElement {
    const bar = h("div", "mandate-toolbar");
    bar.append(choice("Theme", "theme", THEME_IDS.map((id) => [THEME_SHORT[id], id]), prefs.theme, (value) => {
      const theme = value as ThemeId;
      prefs = prefsForTheme(theme, prefs.motion);
      writeStored(prefs);
      setViewParam(theme);
      fitKey = "";
      render();
    }));
    if (options.context === "apex") {
      bar.append(choice("Sample", "sample", SAMPLE_IDS.map((id) => [SAMPLE_LABEL[id], id]), payloadMode ? "" : sampleId, (value) => {
        sampleId = value as SampleId;
        payloadMode = false;
        incoming = null;
        teaching = false;
        selectedId = sampleGraph(sampleId).focusId;
        fitKey = "";
        render();
      }));
    }
    bar.append(choice("Layout", "layout", [
      ["Left to right", "flow-lr"],
      ["Top to bottom", "flow-tb"],
      ["From the record", "radial-from-record"],
    ], prefs.layout, (value) => {
      prefs = { ...prefs, layout: value as LayoutId };
      saveKnob();
    }));
    bar.append(choice("Density", "density", [
      ["Comfortable", "comfortable"],
      ["Compact", "compact"],
      ["Receipt", "receipt"],
    ], prefs.density, (value) => {
      prefs = { ...prefs, density: value as DensityId };
      saveKnob();
    }));
    bar.append(choice("Surface", "surface", [
      ["Paper", "paper"],
      ["Ink", "ink"],
    ], prefs.surface, (value) => {
      prefs = { ...prefs, surface: value as SurfaceId };
      saveKnob();
    }));
    bar.append(choice("Motion", "motion", [
      ["Full", "full"],
      ["Subtle", "subtle"],
      ["Off", "off"],
    ], effectiveMotion(prefs.motion, reduced), (value) => {
      prefs = { ...prefs, motion: value as MotionId };
      saveKnob();
    }, reduced ? ["full"] : []));
    const search = el("input", {
      id: "mandate-search",
      type: "search",
      placeholder: "Hash, tool, or record id",
      "aria-label": "Find a node by label, hash, or record id",
    });
    search.value = query;
    search.addEventListener("input", () => {
      query = search.value.trim().toLowerCase();
      render();
      host.querySelector<HTMLInputElement>("#mandate-search")?.focus();
    });
    const find = h("label", "mandate-find", [h("span", "", ["Find"]), search]);
    bar.append(find);
    bar.append(viewButtons(graph));
    return bar;
  }

  function saveKnob(): void {
    writeStored(prefs);
    fitKey = "";
    render();
  }

  function viewButtons(graph: MandateGraph): HTMLElement {
    const row = h("div", "mandate-actions");
    const canvasBtn = el("button", { type: "button", class: "btn btn-ghost btn-sm mandate-show-canvas", "data-focuskey": "show-canvas" });
    canvasBtn.textContent = "Canvas";
    canvasBtn.setAttribute("aria-pressed", String(!listOnly));
    canvasBtn.addEventListener("click", () => {
      listOnly = false;
      render();
    });
    const listBtn = el("button", { type: "button", class: "btn btn-ghost btn-sm", "data-focuskey": "show-list" });
    listBtn.textContent = "List";
    listBtn.setAttribute("aria-pressed", String(listOnly));
    listBtn.addEventListener("click", () => {
      listOnly = true;
      render();
    });
    row.append(canvasBtn, listBtn);
    if (graph.tamperableId) {
      const tamper = el("button", { type: "button", class: "btn btn-secondary btn-sm", "data-focuskey": "tamper" });
      tamper.textContent = teaching ? "Restore" : "Tamper";
      tamper.addEventListener("click", () => {
        teaching = !teaching;
        render();
      });
      row.append(tamper);
    }
    const copy = el("button", { type: "button", class: "btn btn-primary btn-sm", "data-focuskey": "copy-link" });
    copy.textContent = "Copy link";
    copy.addEventListener("click", () => {
      const payload = source().sharePayload;
      if (!payload) {
        toast("No signed record to copy yet.");
        return;
      }
      const url = canonicalShareUrl(options.shareOrigin, options.sharePath, payload);
      copyText(url, "Copied. The link is the #gp= check.");
    });
    const viewCopy = el("button", { type: "button", class: "btn btn-ghost btn-sm", "data-focuskey": "copy-view" });
    viewCopy.textContent = "Copy this view";
    viewCopy.addEventListener("click", () => {
      const payload = source().sharePayload;
      const url = graphViewUrl(options.shareOrigin, options.sharePath, prefs.theme, payload);
      copyText(url, "Copied. The view is on the link. The record is still #gp=.");
    });
    const mint = el("button", { type: "button", class: "btn btn-ghost btn-sm", "data-focuskey": "mint" });
    mint.textContent = "Mint or revoke";
    mint.addEventListener("click", () => {
      blocked = true;
      render();
    });
    row.append(copy, viewCopy, mint);
    return row;
  }

  function legend(): HTMLElement {
    return h("ul", "mandate-legend", [
      h("li", "", [h("span", "swatch swatch-proof", [], { "aria-hidden": "true" }), "Proof path"]),
      h("li", "", [h("span", "swatch swatch-soft", [], { "aria-hidden": "true" }), "Gate waiting on a person"]),
      h("li", "", [h("span", "swatch swatch-risk", [], { "aria-hidden": "true" }), "Tamper, reject, or revoke"]),
    ]);
  }

  function blockedPanel(): HTMLElement {
    const close = el("button", { type: "button", class: "btn btn-ghost btn-sm" });
    close.textContent = "Close";
    close.addEventListener("click", () => {
      blocked = false;
      render();
    });
    return h("section", "mandate-blocked", [
      h("h3", "", [ISSUER_BLOCKED.title]),
      h("p", "", [ISSUER_BLOCKED.body]),
      h("div", "mandate-actions", [
        h("a", "btn btn-primary btn-sm", ["Request access"], { href: options.accessHref?.trim() || "https://signup.usegatepass.com" }),
        close,
      ]),
    ], { role: "region", "aria-label": ISSUER_BLOCKED.title });
  }

  function body(
    graph: MandateGraph,
    placement: ReturnType<typeof placeGraph>,
    frames: MandateNode[],
    active: MandateNode | null,
    motion: MotionId,
  ): HTMLElement {
    const wrap = h("div", active ? "mandate-body has-drawer" : "mandate-body");
    const main = h("div", "mandate-main");
    if (graph.banner) {
      const role = graph.state === "error" ? "alert" : "status";
      main.append(h("p", `mandate-banner is-${graph.state}`, [graph.banner], { role }));
    }
    if (reduced && prefs.motion === "full") {
      main.append(h("p", "mandate-note", ["Motion is reduced because this browser asked for less motion."]));
    }
    main.append(h("p", "mandate-narrow-note", ["On a narrow window the chain is a list. The canvas is on wider windows."]));
    if (graph.nodes.length === 0) {
      main.append(emptyPanel(graph));
    } else {
      const q = query;
      const visible = graph.nodes.filter((node) => nodeMatches(node, q));
      if (q && visible.length === 0) {
        main.append(h("p", "mandate-banner", ["No node matches that hash or label."], { role: "status" }));
      }
      main.append(canvas(graph, placement, motion, q));
      main.append(nodeList(graph, q));
      if (prefs.theme === "filmstrip" && frames.length > 0) main.append(scrubber(frames));
    }
    wrap.append(main);
    if (active) wrap.append(drawer(active));
    else wrap.append(h("p", "mandate-drawer-hint", ["Select a node to read exact args, the hash, presence, and policy."]));
    return wrap;
  }

  function emptyPanel(graph: MandateGraph): HTMLElement {
    const open = el("button", { type: "button", class: "btn btn-primary" });
    open.textContent = "Open the sample";
    open.addEventListener("click", () => {
      if (options.onOpenSample) {
        options.onOpenSample();
        return;
      }
      payloadMode = false;
      sampleId = "acat";
      teaching = false;
      selectedId = sampleGraph("acat").focusId;
      render();
    });
    const retry = el("button", { type: "button", class: "btn btn-secondary" });
    retry.textContent = "Try again";
    retry.addEventListener("click", () => options.onRetry?.());
    const actions = h("div", "mandate-actions", [open]);
    if (options.onRetry && graph.state === "error") actions.append(retry);
    return h("section", "mandate-empty", [
      h("h3", "", [graph.title]),
      h("p", "", [graph.lede || EMPTY_LEDE]),
      actions,
    ]);
  }

  function canvas(
    graph: MandateGraph,
    placement: ReturnType<typeof placeGraph>,
    motion: MotionId,
    q: string,
  ): HTMLElement {
    const wrap = h("div", "mandate-canvas-wrap", [], { role: "group", "aria-label": "Mandate chain canvas" });
    const world = h("div", "mandate-world");
    world.style.width = `${placement.width}px`;
    world.style.height = `${placement.height}px`;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "mandate-svg");
    svg.setAttribute("width", String(placement.width));
    svg.setAttribute("height", String(placement.height));
    svg.setAttribute("viewBox", `0 0 ${placement.width} ${placement.height}`);
    for (const guide of placement.guides) {
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", String(guide.cx));
      circle.setAttribute("cy", String(guide.cy));
      circle.setAttribute("r", String(guide.r));
      circle.setAttribute("class", "mandate-guide");
      svg.append(circle);
    }
    for (const rail of placement.rails) {
      svg.append(line("mandate-rail", rail.x1, rail.y1, rail.x2, rail.y2, rail.tone, motion === "full" && rail.tone === "risk"));
    }
    for (const edge of placement.edges) {
      const path = line("mandate-edge", edge.x1, edge.y1, edge.x2, edge.y2, edge.edge.tone, false);
      path.dataset.kind = edge.edge.kind;
      const tamperEdge = graph.tamperableId !== null && edge.edge.to === graph.tamperableId && (edge.edge.kind === "receipts" || edge.edge.kind === "tampers" || edge.edge.kind === "approves");
      if (tamperEdge) {
        path.setAttribute("role", "button");
        path.setAttribute("tabindex", "0");
        path.setAttribute("aria-label", teaching ? "Restore the record" : "Tamper the record");
        path.classList.add("is-tamper-edge");
        const toggle = (): void => {
          teaching = !teaching;
          render();
        };
        path.addEventListener("click", toggle);
        path.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toggle();
          }
        });
      }
      svg.append(path);
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.textContent = edge.edge.label;
      label.setAttribute("x", String((edge.x1 + edge.x2) / 2));
      label.setAttribute("y", String((edge.y1 + edge.y2) / 2 - 6));
      label.setAttribute("class", "mandate-edge-label");
      svg.append(label);
    }
    const layer = h("div", "mandate-nodes");
    for (const placed of placement.nodes) {
      const node = placed.node;
      if (q && !nodeMatches(node, q)) continue;
      const button = el("button", { type: "button", class: "mandate-node" });
      button.style.width = `${placed.w}px`;
      button.style.height = `${placed.h}px`;
      button.style.left = `${placed.x}px`;
      button.style.top = `${placed.y}px`;
      button.style.visibility = placed.visibility;
      button.dataset.measured = "true";
      button.dataset.kind = node.kind;
      button.dataset.tone = node.tone;
      button.dataset.id = node.id;
      if (node.status) button.dataset.status = node.status;
      if (node.status === "Tampered" && motion === "full") button.classList.add("is-cut");
      if (selectedId === node.id) button.setAttribute("aria-current", "true");
      button.setAttribute("aria-label", ariaNode(node));
      button.append(
        h("span", "mandate-kicker", [kindLabel(node.kind)]),
        h("span", "mandate-title", [node.title]),
        h("span", "mandate-sub", [node.subtitle]),
      );
      if (node.status) button.append(chipSpan(node.status));
      button.addEventListener("click", () => selectNode(node.id));
      layer.append(button);
    }
    world.append(svg, layer);
    wrap.append(world);
    if (placement.nodes.length > 0) {
      const mini = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      mini.setAttribute("class", "mandate-mini");
      mini.setAttribute("viewBox", `0 0 ${placement.width} ${placement.height}`);
      mini.setAttribute("aria-hidden", "true");
      for (const placed of placement.nodes) {
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", String(placed.x));
        rect.setAttribute("y", String(placed.y));
        rect.setAttribute("width", String(placed.w));
        rect.setAttribute("height", String(placed.h));
        rect.setAttribute("rx", "6");
        mini.append(rect);
      }
      wrap.append(mini, h("p", "mandate-mini-cap", ["Overview. Status is on each node."]));
      const zoom = h("div", "mandate-zoom");
      zoom.append(zoomButton("Zoom in", 1.12), zoomButton("Zoom out", 0.9), zoomButton("Reset zoom", 0));
      wrap.append(zoom);
    }
    return wrap;
  }

  function zoomButton(label: string, factor: number): HTMLButtonElement {
    const button = el("button", { type: "button", class: "btn btn-ghost btn-sm" });
    button.textContent = label;
    button.addEventListener("click", () => {
      if (factor === 0) {
        fitKey = "";
        render();
        return;
      }
      pan.k = Math.min(1.8, Math.max(0.45, pan.k * factor));
      applyPan();
    });
    return button;
  }

  function nodeList(graph: MandateGraph, q: string): HTMLElement {
    const list = h("div", "mandate-list", [], { role: "list", "aria-label": "Mandate chain list" });
    const nodes = frameOrder(graph.nodes).filter((node) => nodeMatches(node, q));
    for (const node of nodes) {
      const button = el("button", { type: "button", class: "mandate-row" });
      button.dataset.id = node.id;
      button.dataset.kind = node.kind;
      if (node.status) button.dataset.status = node.status;
      if (selectedId === node.id) button.setAttribute("aria-current", "true");
      button.setAttribute("aria-label", ariaNode(node));
      button.append(
        h("span", "mandate-kicker", [kindLabel(node.kind)]),
        h("span", "mandate-title", [node.title]),
        h("span", "mandate-sub", [node.subtitle]),
      );
      if (node.status) button.append(chipSpan(node.status));
      button.addEventListener("click", () => selectNode(node.id));
      const item = h("div", "", [button], { role: "listitem" });
      list.append(item);
    }
    return list;
  }

  function scrubber(frames: MandateNode[]): HTMLElement {
    const input = el("input", { type: "range", min: "0", max: String(frames.length - 1), value: String(scrub), "aria-label": "Frame in the chain" });
    const current = frames[scrub];
    input.setAttribute("aria-valuetext", current ? `${kindLabel(current.kind)} ${current.title}` : "Frame");
    input.addEventListener("input", () => {
      scrub = Number(input.value);
      const frame = frames[scrub];
      if (frame) selectNode(frame.id, "scrub");
    });
    return h("label", "mandate-scrub", [h("span", "", ["Frame"]), input]);
  }

  function drawer(node: MandateNode): HTMLElement {
    const close = el("button", { type: "button", class: "btn btn-ghost btn-sm", "data-focuskey": "close-drawer" });
    close.textContent = "Close";
    close.addEventListener("click", () => {
      selectedId = null;
      render();
    });
    const list = h("dl", "mandate-fields");
    for (const field of node.fields) {
      list.append(h("div", "", [
        h("dt", "", [field.label]),
        h("dd", field.mono ? "mono" : "", [field.value]),
      ]));
    }
    const ask = node.fields.some((field) => field.label === "Ask");
    const copyAsk = el("button", { type: "button", class: "btn btn-secondary btn-sm" });
    copyAsk.textContent = "Copy the ask";
    copyAsk.addEventListener("click", () => {
      const payload = source().sharePayload;
      const link = payload ? canonicalShareUrl(options.shareOrigin, options.sharePath, payload) : options.shareOrigin;
      copyText(
        `This record is Rejected. The requester and the approver are the same party. Ask a different person to approve. ${link}`,
        "Copied. Ask a different person. The link is the check.",
      );
    });
    return h("aside", "mandate-drawer", [
      h("div", "mandate-drawer-top", [
        h("p", "kicker", [kindLabel(node.kind)]),
        close,
      ]),
      h("h3", "", [node.title], { id: "mandate-drawer-title", tabindex: "-1" }),
      h("p", "", [node.subtitle]),
      node.status ? statusChip(node.status) : h("span", ""),
      list,
      ask ? copyAsk : h("span", ""),
    ], { role: "dialog", "aria-labelledby": "mandate-drawer-title" });
  }

  function selectNode(id: string, focus: "drawer" | "scrub" = "drawer"): void {
    selectedId = id;
    const frames = frameOrder(shown().nodes);
    const index = frames.findIndex((node) => node.id === id);
    if (index >= 0) scrub = index;
    render();
    if (focus === "scrub") host.querySelector<HTMLElement>(".mandate-scrub input")?.focus();
    else host.querySelector<HTMLElement>("#mandate-drawer-title")?.focus();
  }

  function bindCanvas(graph: MandateGraph): void {
    const wrap = host.querySelector<HTMLElement>(".mandate-canvas-wrap");
    const world = host.querySelector<HTMLElement>(".mandate-world");
    if (!wrap || !world || graph.nodes.length === 0) return;
    wrap.addEventListener("wheel", (event) => {
      event.preventDefault();
      pan.k = Math.min(1.8, Math.max(0.45, pan.k * (event.deltaY < 0 ? 1.06 : 0.94)));
      applyPan();
    }, { passive: false });
    let drag: { x: number; y: number; px: number; py: number } | null = null;
    wrap.addEventListener("pointerdown", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".mandate-node, .mandate-zoom, .mandate-mini, button")) return;
      drag = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
      wrap.setPointerCapture(event.pointerId);
    });
    wrap.addEventListener("pointermove", (event) => {
      if (!drag) return;
      pan.x = drag.px + (event.clientX - drag.x);
      pan.y = drag.py + (event.clientY - drag.y);
      applyPan();
    });
    const end = (): void => {
      drag = null;
    };
    wrap.addEventListener("pointerup", end);
    wrap.addEventListener("pointercancel", end);
  }

  function applyPan(): void {
    const world = host.querySelector<HTMLElement>(".mandate-world");
    if (!world) return;
    world.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${pan.k})`;
  }

  function onArrows(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      if (blocked) {
        blocked = false;
        render();
        return;
      }
      if (selectedId) {
        const previous = selectedId;
        selectedId = null;
        render();
        host.querySelector<HTMLElement>(`[data-id="${cssEscape(previous)}"]`)?.focus();
      }
      return;
    }
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (!target.closest(".mandate-nodes, .mandate-list")) return;
    const nodes = frameOrder(shown().nodes).filter((node) => nodeMatches(node, query));
    if (nodes.length === 0) return;
    event.preventDefault();
    const current = selectedId ? nodes.findIndex((node) => node.id === selectedId) : nodes.findIndex((node) => node.id === target.dataset.id);
    const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
    const next = nodes[(current + delta + nodes.length) % nodes.length];
    if (!next) return;
    selectNode(next.id);
  }

  render();

  return {
    setGraph(graph: MandateGraph) {
      incoming = graph;
      payloadMode = false;
      teaching = false;
      selectedId = graph.focusId;
      fitKey = "";
      render();
    },
    destroy() {
      dead = true;
      document.removeEventListener("keydown", onKey);
    },
  };
}

function choice(
  legend: string,
  name: string,
  options: Array<[string, string]>,
  current: string,
  onPick: (value: string) => void,
  disabled: string[] = [],
): HTMLElement {
  const group = h("fieldset", "mandate-choice");
  group.append(h("legend", "", [legend]));
  const row = h("div", "mandate-picks", [], { role: "radiogroup", "aria-label": legend });
  for (const [label, value] of options) {
    const button = el("button", { type: "button", "data-choice": name, "data-value": value });
    button.textContent = label;
    button.setAttribute("aria-pressed", String(value === current));
    if (disabled.includes(value)) {
      button.disabled = true;
      button.title = "Unavailable while the browser asks for less motion";
    }
    button.addEventListener("click", () => onPick(value));
    row.append(button);
  }
  group.append(row);
  return group;
}

function line(
  className: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  tone: string,
  snap: boolean,
): SVGPathElement {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", `M ${x1} ${y1} L ${x2} ${y2}`);
  path.setAttribute("class", snap ? `${className} is-snap` : className);
  path.dataset.tone = tone;
  return path;
}

function frameOrder(nodes: MandateNode[]): MandateNode[] {
  const rank = { above: 0, main: 1, below: 2 };
  return [...nodes].sort((a, b) => a.order - b.order || rank[a.lane] - rank[b.lane] || a.id.localeCompare(b.id));
}

function nodeMatches(node: MandateNode, query: string): boolean {
  if (!query) return true;
  const hay = `${node.search} ${node.title} ${node.subtitle} ${node.fields.map((field) => `${field.label} ${field.value}`).join(" ")}`.toLowerCase();
  return hay.includes(query);
}

function ariaNode(node: MandateNode): string {
  const status = node.status ? `, ${node.status}` : "";
  return `${kindLabel(node.kind)} ${node.title}, ${node.subtitle}${status}`;
}

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStored(prefs: MandatePrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, serializePrefs(prefs));
  } catch {
    /* Storage can be blocked. The choice still applies on this page. */
  }
}

function setViewParam(theme: ThemeId): void {
  const url = new URL(location.href);
  url.searchParams.set("view", theme);
  history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

function copyText(text: string, ok: string): void {
  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    toast("Could not copy from this browser.");
    return;
  }
  void clipboard.writeText(text).then(
    () => toast(ok),
    () => toast("Could not copy from this browser."),
  );
}

function chipSpan(word: string): HTMLElement {
  const chip = statusChip(word);
  const span = h("span", chip.className);
  while (chip.firstChild) span.append(chip.firstChild);
  return span;
}

function toast(message: string): void {
  document.querySelector(".mandate-toast")?.remove();
  const node = h("div", "mandate-toast", [message], { role: "status" });
  document.body.append(node);
  window.setTimeout(() => node.remove(), 2800);
}

function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(value);
  return value.replace(/"/g, "");
}
