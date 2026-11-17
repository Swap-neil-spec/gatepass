export const EMPTY_TITLE = "Nothing checked yet";
export const EMPTY_BODY =
  "Paste a record, or use Check the sample record. No result is shown until you do.";
export const LOADING_TITLE = "Checking";
export const LOADING_BODY = "Reading the receipt and running the same checks as the command.";
export const ERROR_TITLE = "Could not verify";

export interface NoticeCopy {
  title: string;
  body: string;
}

export function verifierMessage(phase: "empty" | "loading" | "error", detail?: string): NoticeCopy {
  if (phase === "empty") return { title: EMPTY_TITLE, body: EMPTY_BODY };
  if (phase === "loading") return { title: LOADING_TITLE, body: LOADING_BODY };
  const body = detail && detail.trim().length > 0 ? detail.trim() : "The receipt could not be read.";
  return { title: ERROR_TITLE, body };
}

export function renderNotice(
  doc: Document,
  phase: "empty" | "loading" | "error",
  detail?: string,
): HTMLElement {
  const message = verifierMessage(phase, detail);
  const root = doc.createElement("div");
  root.className = `state state-${phase} gp-state gp-state-${phase}`;
  root.setAttribute("role", phase === "error" ? "alert" : "status");
  root.setAttribute("aria-busy", phase === "loading" ? "true" : "false");
  const title = doc.createElement("h2");
  title.textContent = message.title;
  const body = doc.createElement("p");
  body.textContent = message.body;
  root.append(title, body);
  return root;
}
