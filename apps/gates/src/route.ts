export type GateView = "start" | "timeline" | "mandate" | "verifier" | "usecase";

export interface AppRoute {
  view: GateView;
  tree: string;
  record: string | null;
  usecase: string;
}

const TREES = new Set(["narrow", "equal", "widened", "revoked"]);
const USES = new Set(["payments", "treasury", "destructive", "exports", "code"]);

export function makeRoute(partial: Partial<AppRoute> & Pick<AppRoute, "view">): AppRoute {
  return {
    tree: "widened",
    record: null,
    usecase: "payments",
    ...partial,
  };
}

export function parseRoute(hash: string): AppRoute {
  let body = hash.startsWith("#") ? hash.slice(1) : hash;
  if (body.startsWith("/")) body = body.slice(1);
  try {
    body = decodeURIComponent(body);
  } catch {
    body = hash.replace(/^#\/?/, "");
  }
  const slash = body.indexOf("/");
  const head = (slash === -1 ? body : body.slice(0, slash)).trim();
  const rest = slash === -1 ? "" : body.slice(slash + 1);
  if (head === "mandate") return makeRoute({ view: "mandate", tree: TREES.has(rest) ? rest : "widened" });
  if (head === "verifier") return makeRoute({ view: "verifier" });
  if (head === "use") return makeRoute({ view: "usecase", usecase: USES.has(rest) ? rest : "payments" });
  if (head === "timeline") return makeRoute({ view: "timeline", record: rest || null });
  if (head === "start" || head === "") return makeRoute({ view: "start" });
  return makeRoute({ view: "start" });
}

export function formatRoute(route: AppRoute): string {
  if (route.view === "start") return "#start";
  if (route.view === "mandate") return `#mandate/${route.tree}`;
  if (route.view === "verifier") return "#verifier";
  if (route.view === "usecase") return `#use/${route.usecase}`;
  if (route.record) return `#timeline/${encodeURIComponent(route.record)}`;
  return "#timeline";
}

export function sameRoute(left: AppRoute, right: AppRoute): boolean {
  return left.view === right.view && left.tree === right.tree && left.record === right.record && left.usecase === right.usecase;
}
