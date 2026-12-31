const REDUCE = window.matchMedia("(prefers-reduced-motion: reduce)");

export function mountSpotlight(root: ParentNode = document): void {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(".spotlight"));
  for (const node of nodes) bindSpotlight(node);
}

export function bindSpotlight(node: HTMLElement): void {
  if (node.dataset.spotlightBound === "true") return;
  node.dataset.spotlightBound = "true";
  const move = (event: PointerEvent) => {
    if (REDUCE.matches) return;
    const box = node.getBoundingClientRect();
    const x = ((event.clientX - box.left) / Math.max(box.width, 1)) * 100;
    const y = ((event.clientY - box.top) / Math.max(box.height, 1)) * 100;
    node.style.setProperty("--spot-x", `${x.toFixed(2)}%`);
    node.style.setProperty("--spot-y", `${y.toFixed(2)}%`);
  };
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerleave", () => {
    node.style.removeProperty("--spot-x");
    node.style.removeProperty("--spot-y");
  });
}
