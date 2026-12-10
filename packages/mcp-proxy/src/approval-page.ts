export function approvalHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Approve this call</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f4f1eb; color: #1c1915; font: 16px/1.45 "Iowan Old Style", Palatino, Georgia, serif; }
  main { max-width: 68rem; margin: 0 auto; padding: 1.25rem 1.5rem 2.5rem; }
  h1 { font-size: 1.5rem; line-height: 1.2; margin: 0 0 0.35rem; }
  h2 { font-size: 1.15rem; margin: 0; }
  p { margin: 0 0 0.75rem; }
  .lede { color: #5c564e; max-width: 42rem; }
  article { background: #fbfaf7; border: 1px solid #e6dfd4; border-radius: 12px; padding: 1rem 1.1rem; margin: 0 0 1rem; }
  @media (min-width: 960px) {
    article { display: grid; grid-template-columns: minmax(0, 1fr) minmax(16rem, 22rem); column-gap: 1.5rem; row-gap: 0.35rem; align-items: start; }
    article > h2, article > .args, article > .meta { grid-column: 1; }
    article > .actions { grid-column: 2; grid-row: 1 / span 6; align-self: start; }
  }
  .args { max-height: calc(100vh - 11.5rem); overflow: auto; border-radius: 8px; }
  .args:focus-visible { outline: 3px solid #1c1915; outline-offset: 2px; }
  table { width: 100%; border-collapse: collapse; margin: 0; }
  th, td { text-align: left; vertical-align: top; padding: 0.35rem 0; border-bottom: 1px solid #e6dfd4; }
  th { width: 8rem; color: #5c564e; font-weight: 600; }
  td { font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; overflow-wrap: anywhere; }
  .actions { display: flex; flex-direction: column; align-items: stretch; gap: 0.5rem; }
  button { font: inherit; border-radius: 8px; min-height: 44px; padding: 0.55rem 0.9rem; cursor: pointer; }
  button:focus-visible, a:focus-visible { outline: 3px solid #1c1915; outline-offset: 2px; }
  button:disabled { cursor: wait; opacity: 0.7; }
  .primary { background: #1c1915; color: #fbfaf7; border: 1px solid #1c1915; }
  .secondary { background: #fbfaf7; color: #1c1915; border: 1px solid #1c1915; }
  .danger { background: #f8e8e4; color: #8f2d2d; border: 1px solid #8f2d2d; }
  #error { background: #f8e8e4; color: #8f2d2d; border-radius: 8px; padding: 0.75rem 1rem; }
  #loading[hidden], #error[hidden], #empty[hidden] { display: none; }
  @media (max-width: 959px) {
    .args { max-height: none; }
    .actions { flex-direction: row; flex-wrap: wrap; position: sticky; bottom: 0; background: #fbfaf7; padding-top: 0.75rem; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
</style>
</head>
<body>
<main id="content">
  <h1 id="title" tabindex="-1">Approve this call</h1>
  <p class="lede">A person decides here. The tool does not run until you approve the exact arguments.</p>
  <p id="loading" role="status" aria-live="polite">Loading.</p>
  <p id="error" role="alert" hidden>This page could not load the call. Refresh and try again.</p>
  <div id="empty" hidden>
    <p>Nothing is waiting. When a call needs a person, it shows up here.</p>
  </div>
  <div id="list"></div>
</main>
<noscript><p>This page needs JavaScript so you can approve on this computer.</p></noscript>
<script src="/approval.js"></script>
</body>
</html>`;
}

export function approvalScript(): string {
  return `const matched = location.pathname.match(/^\\/s\\/([0-9a-f]{64})$/);
const secret = matched ? matched[1] : "";
const loading = document.querySelector("#loading");
const error = document.querySelector("#error");
const empty = document.querySelector("#empty");
const list = document.querySelector("#list");
const title = document.querySelector("#title");

function showError(text) {
  error.hidden = false;
  error.textContent = text;
}

function clearError() {
  error.hidden = true;
  error.textContent = "";
}

function bytesToB64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function b64ToBytes(value) {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded.replaceAll("-", "+").replaceAll("_", "/"));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function readJson(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || "The page could not complete that step.");
  return body;
}

function renderArgs(args) {
  const wrap = document.createElement("div");
  wrap.className = "args";
  wrap.tabIndex = 0;
  wrap.setAttribute("aria-label", "Exact arguments");
  const table = document.createElement("table");
  const entries = Object.entries(args || {});
  if (entries.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 2;
    cell.textContent = "No arguments.";
    row.append(cell);
    table.append(row);
    wrap.append(table);
    return wrap;
  }
  for (const [key, value] of entries) {
    const row = document.createElement("tr");
    const head = document.createElement("th");
    head.scope = "row";
    head.textContent = key;
    const cell = document.createElement("td");
    cell.textContent = typeof value === "string" ? value : JSON.stringify(value);
    row.append(head, cell);
    table.append(row);
  }
  wrap.append(table);
  return wrap;
}

function setBusy(article, text) {
  article.setAttribute("aria-busy", "true");
  loading.hidden = false;
  loading.textContent = text;
  for (const button of article.querySelectorAll("button")) button.disabled = true;
}

function clearBusy(article) {
  article.removeAttribute("aria-busy");
  loading.hidden = true;
  loading.textContent = "Loading.";
  for (const button of article.querySelectorAll("button")) button.disabled = false;
}

async function post(path, body) {
  return readJson("/s/" + secret + path, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
}

async function passkeyIds() {
  const body = await readJson("/s/" + secret + "/passkeys", { headers: { accept: "application/json" } });
  return Array.isArray(body.ids) ? body.ids : [];
}

async function enroll(item, credential) {
  const response = credential.response;
  await post("/enroll", {
    id: item.id,
    nonce: item.nonce,
    credentialId: credential.id,
    clientDataJSON: bytesToB64(new Uint8Array(response.clientDataJSON)),
    attestationObject: bytesToB64(new Uint8Array(response.attestationObject)),
  });
}

async function assertionBody(item, credential) {
  const response = credential.response;
  return {
    id: item.id,
    nonce: item.nonce,
    decision: "approve",
    method: "webauthn",
    assertion: {
      credentialId: credential.id,
      authenticatorData: bytesToB64(new Uint8Array(response.authenticatorData)),
      clientDataJSON: bytesToB64(new Uint8Array(response.clientDataJSON)),
      signature: bytesToB64(new Uint8Array(response.signature)),
    },
  };
}

async function createPasskey(item) {
  const challenge = new TextEncoder().encode(item.actionHash);
  return navigator.credentials.create({
    publicKey: {
      challenge: challenge,
      rp: { name: "GatePass", id: "localhost" },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "approver", displayName: "Approver" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -8 }],
      authenticatorSelection: { userVerification: "required", residentKey: "preferred" },
      timeout: 60000,
      attestation: "none",
    },
  });
}

async function getAssertion(item, ids, challengeText) {
  const challenge = new TextEncoder().encode(challengeText || item.actionHash);
  const allow = ids.map((id) => ({ type: "public-key", id: b64ToBytes(id) }));
  return navigator.credentials.get({
    publicKey: {
      challenge: challenge,
      rpId: "localhost",
      userVerification: "required",
      timeout: 60000,
      allowCredentials: allow,
    },
  });
}

async function approvePasskey(item, article) {
  if (!window.PublicKeyCredential) {
    showError("This browser has no passkey. Use the key on this computer.");
    return;
  }
  setBusy(article, "Waiting for the passkey.");
  clearError();
  try {
    let ids = await passkeyIds();
    if (ids.length === 0) {
      const created = await createPasskey(item);
      if (!created) throw new Error("The passkey was not created.");
      await enroll(item, created);
      ids = [created.id];
    }
    const assertion = await getAssertion(item, ids);
    if (!assertion) throw new Error("The passkey was not used.");
    await post("/decision", await assertionBody(item, assertion));
    finish(article, "Approved with a passkey. Call the tool again with the same arguments.");
  } catch (cause) {
    const name = cause && cause.name;
    if (name === "NotAllowedError") showError("The passkey step was cancelled.");
    else showError(cause && cause.message ? cause.message : "The passkey could not sign this call. You can approve with the key on this computer.");
  } finally {
    clearBusy(article);
  }
}

async function signMandatePasskey(item, article) {
  if (!window.PublicKeyCredential) {
    showError("This browser has no passkey. Use the key on this computer.");
    return;
  }
  setBusy(article, "Waiting for the passkey.");
  clearError();
  try {
    let ids = await passkeyIds();
    if (ids.length === 0) {
      const created = await createPasskey(item);
      if (!created) throw new Error("The passkey was not created.");
      await enroll(item, created);
      ids = [created.id];
    }
    const preview = await post("/mandate", { id: item.id, nonce: item.nonce, method: "webauthn" });
    if (!preview || preview.ok !== true || typeof preview.termsHash !== "string") {
      throw new Error(preview && preview.message ? preview.message : "This mandate could not be read.");
    }
    const assertion = await getAssertion(item, ids, preview.termsHash);
    if (!assertion) throw new Error("The passkey was not used.");
    const response = assertion.response;
    await post("/decision", {
      id: item.id,
      nonce: item.nonce,
      decision: "approve_mandate",
      method: "webauthn",
      assertion: {
        credentialId: assertion.id,
        authenticatorData: bytesToB64(new Uint8Array(response.authenticatorData)),
        clientDataJSON: bytesToB64(new Uint8Array(response.clientDataJSON)),
        signature: bytesToB64(new Uint8Array(response.signature)),
      },
    });
    finish(article, "Mandate signed. Calls inside it run, and each one gets its own record.");
  } catch (cause) {
    const name = cause && cause.name;
    if (name === "NotAllowedError") showError("The passkey step was cancelled.");
    else showError(cause && cause.message ? cause.message : "The passkey could not sign this mandate.");
  } finally {
    clearBusy(article);
  }
}

async function approveLocal(item, article, decision, approverId) {
  setBusy(article, "Signing with the key on this computer.");
  clearError();
  try {
    await post("/decision", { id: item.id, nonce: item.nonce, decision: decision || "approve", method: "ed25519", approverId: approverId || undefined });
    finish(article, "Approved with the key on this computer. Call the tool again with the same arguments.");
  } catch (cause) {
    showError(cause && cause.message ? cause.message : "The key on this computer could not sign this call.");
  } finally {
    clearBusy(article);
  }
}

async function deny(item, article) {
  setBusy(article, "Recording the denial.");
  clearError();
  try {
    await post("/decision", { id: item.id, nonce: item.nonce, decision: "deny", method: "ed25519" });
    finish(article, "Denied. The tool will not run.");
  } catch (cause) {
    showError(cause && cause.message ? cause.message : "The denial was not recorded.");
  } finally {
    clearBusy(article);
  }
}

function finish(article, text) {
  article.replaceChildren();
  const note = document.createElement("p");
  note.tabIndex = -1;
  note.textContent = text;
  article.append(note);
  note.focus();
}

function render(items, passkeyOnly, approvers) {
  list.replaceChildren();
  loading.hidden = true;
  if (!items || items.length === 0) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  for (const item of items) {
    const article = document.createElement("article");
    const heading = document.createElement("h2");
    heading.textContent = item.tool;
    const passkey = document.createElement("button");
    passkey.type = "button";
    passkey.className = "primary";
    passkey.textContent = "Approve with a passkey";
    passkey.addEventListener("click", () => { void approvePasskey(item, article); });
    const refuse = document.createElement("button");
    refuse.type = "button";
    refuse.className = "danger";
    refuse.textContent = "Deny";
    refuse.addEventListener("click", () => { void deny(item, article); });
    const actions = document.createElement("div");
    actions.className = "actions";
    actions.setAttribute("role", "group");
    actions.setAttribute("aria-label", "Decision");
    actions.append(passkey);
    const note = document.createElement("p");
    if (!passkeyOnly) {
      const keys = Array.isArray(approvers) && approvers.length > 1 ? approvers : [{ id: "", label: "the key on this computer" }];
      for (const key of keys) {
        const local = document.createElement("button");
        local.type = "button";
        local.className = "secondary";
        local.textContent = key.id ? "Approve with " + key.label : "Approve with the key on this computer";
        local.addEventListener("click", () => { void approveLocal(item, article, "approve", key.id); });
        actions.append(local);
      }
    } else {
      note.textContent = "A passkey is required on this computer.";
    }
    actions.append(refuse);
    const mandateText = item.amount
      ? "Sign a mandate: this tool, up to " + item.amount + " " + (item.currency || "USD") + ", 5 uses, 15 minutes"
      : "Sign a mandate: this tool, 5 uses, 15 minutes";
    if (!passkeyOnly) {
      const mandate = document.createElement("button");
      mandate.type = "button";
      mandate.className = "secondary";
      mandate.textContent = mandateText;
      mandate.addEventListener("click", () => { void approveLocal(item, article, "approve_mandate"); });
      actions.append(mandate);
    }
    const passkeyMandate = document.createElement("button");
    passkeyMandate.type = "button";
    passkeyMandate.className = "secondary";
    passkeyMandate.textContent = "Passkey. " + mandateText;
    passkeyMandate.addEventListener("click", () => { void signMandatePasskey(item, article); });
    actions.append(passkeyMandate);
    if (item.budget) {
      const budget = document.createElement("button");
      budget.type = "button";
      budget.className = "secondary";
      budget.textContent = "Approve this call and the budget";
      budget.addEventListener("click", () => { void approveLocal(item, article, "approve_budget"); });
      actions.append(budget);
    }
    article.append(heading, renderArgs(item.args));
    if (Array.isArray(item.resolved)) {
      for (const resolved of item.resolved) {
        if (typeof resolved !== "string" || resolved.length === 0) continue;
        const target = document.createElement("p");
        target.className = "meta";
        target.textContent = "Resolved target: " + resolved;
        article.append(target);
      }
    }
    if (item.required > 1) {
      const count = document.createElement("p");
      count.className = "meta";
      count.textContent = item.signed + " of " + item.required + " approvals are recorded. Each approval must use a different key.";
      article.append(count);
    }
    if (passkeyOnly) {
      note.className = "meta";
      article.append(note);
    }
    article.append(actions);
    list.append(article);
  }
}

async function load() {
  document.body.setAttribute("aria-busy", "true");
  try {
    const body = await readJson("/s/" + secret + "/pending", { headers: { accept: "application/json" } });
    render(body.items, body.passkeyOnly === true, body.approvers);
    title.focus();
  } catch {
    loading.hidden = true;
    empty.hidden = true;
    showError("This page could not load the call. Refresh and try again.");
  } finally {
    document.body.removeAttribute("aria-busy");
  }
}

if (!secret) {
  loading.hidden = true;
  showError("This approval link is not valid.");
} else {
  void load();
}
`;
}

