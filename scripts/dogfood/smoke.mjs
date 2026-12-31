import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const started = new Date().toISOString();
const pages = [
  { url: "http://127.0.0.1:4175", script: "signup" },
  { url: "http://127.0.0.1:4173", script: "verify" },
  { url: "http://127.0.0.1:4174", script: "tier" },
];

const children = [];
for (const page of pages) {
  if (await up(page.url)) continue;
  const child = spawn("npm", ["run", page.script], { stdio: "ignore" });
  children.push(child);
  await waitFor(page.url);
}

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage();
try {
  process.stdout.write(`smoke start ${started}\n`);

  const aapOut = join(dirWait(), "aap.json");
  const aap = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "packages/aap-adapter/src/cli.ts",
      "record",
      "packages/aap-adapter/fixtures/approved-request.json",
      "--mandate",
      "packages/aap-adapter/fixtures/mandate.json",
      "--out",
      aapOut,
    ],
    { encoding: "utf8" },
  );
  if (aap.status !== 0 || !aap.stdout.includes("Verified")) {
    fail(aap.stdout || aap.stderr || "AAP adapter did not emit a verifiable record");
  }
  const aapVerified = spawnSync(process.execPath, ["--import", "tsx", "packages/cli/src/main.ts", "verify", aapOut], {
    encoding: "utf8",
  });
  if (aapVerified.status !== 0 || !aapVerified.stdout.includes("Verified")) {
    fail(aapVerified.stdout || aapVerified.stderr || "gatepass verify rejected the AAP record");
  }
  const aapSame = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "packages/aap-adapter/src/cli.ts",
      "record",
      "packages/aap-adapter/fixtures/approved-request.json",
      "--mandate",
      "packages/aap-adapter/fixtures/same-party-mandate.json",
      "--out",
      join(dirWait(), "aap-same.json"),
    ],
    { encoding: "utf8" },
  );
  if (aapSame.status === 0 || !aapSame.stdout.includes("same_party")) {
    fail(aapSame.stdout || "same-party AAP record was accepted");
  }

  await page.goto("http://127.0.0.1:4175", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Request access" }).click();
  await page.getByRole("alert").filter({ hasText: "Nothing was saved." }).waitFor({ timeout: 4000 });
  await page.locator("#email").fill(`ops-${Date.now()}@firm.example`);
  await page.locator("#role-builder").focus();
  await page.keyboard.press("ArrowRight");
  if ((await page.locator("#role-compliance").getAttribute("aria-checked")) !== "true") {
    fail("arrow keys did not move the role choice");
  }
  await page.locator("#agent-stack").fill("MCP");
  await page.locator("#pace-10_100").click();
  await page.getByRole("button", { name: "Request access" }).click();
  await page.getByText("You're on the list", { exact: true }).waitFor({ timeout: 8000 });
  await text(page, "This page is your confirmation.");
  await text(page, "No mail provider is configured.");
  const guardEmail = `guard-${Date.now()}@firm.example`;
  const posted = await fetch("http://127.0.0.1:4175/api/waitlist", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: guardEmail, product: "guard", role: "builder", agentStack: "MCP", actionsPerDay: "under_10" }),
  });
  const postedBody = await posted.json();
  if (!posted.ok || postedBody.product !== "guard" || postedBody.retention !== "kept") {
    fail(`guard product was not kept: ${posted.status} ${JSON.stringify(postedBody)}`);
  }
  const stored = readFileSync(new URL("../../apps/signup/data/waitlist.jsonl", import.meta.url), "utf8");
  const guardRow = stored
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .find((row) => row.email === guardEmail);
  if (!guardRow || guardRow.product !== "guard") fail(`product was not stored for ${guardEmail}`);

  await page.goto("http://127.0.0.1:4175/mint/", { waitUntil: "networkidle" });
  await page.locator("#case-ref").fill("X");
  await page.getByRole("button", { name: "Mint a Decision Record" }).click();
  await page.getByRole("alert").filter({ hasText: "case reference" }).waitFor({ timeout: 4000 });
  await page.locator("#case-ref").fill("NOTE-1001");
  await page.locator("#tool-read_case").focus();
  await page.keyboard.press("ArrowRight");
  if ((await page.locator("#tool-draft_status").getAttribute("aria-checked")) !== "true") {
    fail("arrow keys did not move the mint action");
  }
  await page.getByRole("button", { name: "Mint a Decision Record" }).click();
  await page.getByText("Your check link is ready.").waitFor({ timeout: 8000 });
  await text(page, "public test key");
  await text(page, "not a hosted production key");
  const minted = await page.locator("#open-check").getAttribute("href");
  if (!minted?.includes("#gp=") || !minted.startsWith("http://127.0.0.1:4173/")) fail(`mint link: ${minted}`);
  await page.goto(minted, { waitUntil: "networkidle" });
  await page.locator("#verdict", { hasText: "Valid" }).waitFor({ timeout: 8000 });
  await text(page, "NOTE-1001");

  await page.goto("http://localhost:4174", { waitUntil: "networkidle" });
  await text(page, "need a person");
  if ((await page.locator("#presence-stub").count()) !== 0) fail("the checkbox stub is on the default desk");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "finished WebAuthn ceremony" }).waitFor({ timeout: 4000 });
  if ((await page.locator("[data-decision-record]").count()) !== 0) fail("a high-risk approve ran without presence");
  const client = await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.locator("#presence-webauthn").click();
  await page.locator("[data-presence-state='webauthn_local']").waitFor({ timeout: 8000 });
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  const banner = page.locator("[data-decision-record]");
  await banner.waitFor();
  const recordId = await banner.getAttribute("data-record-id");
  const revoke = await banner.getAttribute("data-revoke");
  const policy = await banner.getAttribute("data-policy");
  const presence = await banner.getAttribute("data-presence");
  if (!recordId?.startsWith("dr_tier_")) fail(`decision record id missing: ${recordId}`);
  if (revoke !== "active") fail(`revoke status ${revoke}`);
  if (policy !== "2026-10-28") fail(`policy version ${policy}`);
  if (presence !== "webauthn_local") fail(`presence ${presence}`);
  await text(page, "Would have sent");
  const raw = await page.locator("#decision-record-json").textContent();
  if (!raw?.includes(recordId)) fail("desk did not publish the signed record");
  const draft = await page.locator("pre.draft").first().textContent();
  if (!draft) fail("the approver draft is missing");
  await page.getByRole("button", { name: "Request an approval from someone" }).click();
  await page.locator("#invite-copy").click();
  const invite = await page.locator("#invite-copy").getAttribute("data-invite-url");
  if (!invite?.includes("#ask=") || !invite.startsWith("http://localhost:4174/")) {
    fail(`invite link is not this desk: ${invite}`);
  }
  await page.goto(invite, { waitUntil: "networkidle" });
  await text(page, "ACAT-9001");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "finished WebAuthn ceremony" }).waitFor({ timeout: 4000 });
  await page.locator("#presence-webauthn").click();
  await page.locator("[data-presence-state='webauthn_local']").waitFor({ timeout: 8000 });
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  const second = page.locator("[data-decision-record]");
  await second.waitFor();
  const secondId = await second.getAttribute("data-record-id");
  if (!secondId || secondId === recordId) fail(`next approval did not issue a new record: ${secondId}`);
  const dir = mkdtempSync(join(tmpdir(), "gatepass-smoke-"));
  const file = join(dir, "decision.json");
  writeFileSync(file, raw);
  const verified = spawnSync(process.execPath, ["--import", "tsx", "packages/cli/src/main.ts", "verify", file], {
    encoding: "utf8",
  });
  if (verified.status !== 0 || !verified.stdout.includes(recordId) || !verified.stdout.includes("Revoke status active")) {
    fail(verified.stdout || verified.stderr || "gatepass verify rejected the desk record");
  }
  const argsFile = join(dir, "args.json");
  writeFileSync(argsFile, draft);
  const bound = spawnSync(
    process.execPath,
    ["--import", "tsx", "packages/cli/src/main.ts", "verify", file, "--args", argsFile, "--require-active"],
    { encoding: "utf8" },
  );
  if (bound.status !== 0 || !bound.stdout.includes("Revoke status active")) {
    fail(bound.stdout || bound.stderr || "argument hash did not match the signed record");
  }
  const wrongArgs = JSON.parse(draft);
  wrongArgs.template = "changed_after_approval";
  const wrongFile = join(dir, "wrong-args.json");
  writeFileSync(wrongFile, JSON.stringify(wrongArgs));
  const unbound = spawnSync(
    process.execPath,
    ["--import", "tsx", "packages/cli/src/main.ts", "verify", file, "--args", wrongFile],
    { encoding: "utf8" },
  );
  if (unbound.status === 0 || !unbound.stdout.includes("args_mismatch")) {
    fail(unbound.stdout || "changed arguments were accepted");
  }
  const broken = JSON.parse(raw);
  broken.result = "executed";
  const tamperedFile = join(dir, "tampered.json");
  writeFileSync(tamperedFile, JSON.stringify(broken));
  const rejected = spawnSync(process.execPath, ["--import", "tsx", "packages/cli/src/main.ts", "verify", tamperedFile], {
    encoding: "utf8",
  });
  if (rejected.status === 0 || !rejected.stdout.includes("Tampered")) fail("a changed record still verified");

  await page.goto("http://127.0.0.1:4173", { waitUntil: "networkidle" });
  const description = await page.locator('meta[name="description"]').getAttribute("content");
  const og = await page.locator('meta[property="og:description"]').getAttribute("content");
  if (!description?.includes("Rejected") || !description.includes("Not a certification")) {
    fail(`verify description is missing the honest check: ${description}`);
  }
  if (!og?.includes("Not a certification")) fail(`og description is missing the limit: ${og}`);
  if (`${description} ${og}`.toLowerCase().includes("compliant")) fail("verify meta claims compliance");
  if ((await page.locator('meta[name="robots"]').count()) !== 0) fail("verify page still sets robots");
  await page.getByRole("tab", { name: "Paste" }).click();
  await page.locator("#payload").fill(raw);
  await page.getByRole("button", { name: "Check this link" }).click();
  await page.locator("#glance-status", { hasText: "Valid. Arguments bound. Not revoked." }).waitFor({ timeout: 8000 });
  await text(page, recordId);
  await page.getByRole("link", { name: "Issue your own Decision Record", exact: true }).waitFor({ timeout: 4000 });
  await page.getByRole("link", { name: "Decision Record spec v0.1, experimental" }).waitFor();

  await page.getByRole("tab", { name: "Rejected" }).click();
  await page.locator("#glance-status", { hasText: "Rejected. The requester and the approver are the same party." }).waitFor({ timeout: 8000 });
  await text(page, "drafter-02");
  if ((await page.getByRole("link", { name: "Issue your own Decision Record", exact: true }).count()) !== 0) {
    fail("the issue link showed on a rejected record");
  }
  await page.getByRole("button", { name: "Copy link" }).click();
  const shared = await page.locator("#copy-link").getAttribute("data-share-url");
  if (!shared?.includes("#gp=") || !shared.startsWith("http://127.0.0.1:4173/")) {
    fail(`share link is not this origin with a record: ${shared}`);
  }
  await page.goto(shared, { waitUntil: "networkidle" });
  await page.locator("#glance-status", { hasText: "Rejected. The requester and the approver are the same party." }).waitFor({ timeout: 8000 });
  await page.locator(".glance-word", { hasText: "Rejected" }).waitFor();

  await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "Paste" }).click();
  await page.locator("#payload-file").setInputFiles(file);
  await page.locator("#glance-status", { hasText: "Valid. Arguments bound. Not revoked." }).waitFor({ timeout: 8000 });

  await page.goto("http://127.0.0.1:4174", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Revoke drafter-02" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click();
  await text(page, "no longer has authority");
  await text(page, "Drafter revoked");
  const latest = await page.locator("#latest-decision-record-json").textContent();
  if (!latest) fail("revoke did not publish a decision record");
  const revokeFile = join(dir, "revoke.json");
  writeFileSync(revokeFile, latest);
  const stillActive = spawnSync(
    process.execPath,
    ["--import", "tsx", "packages/cli/src/main.ts", "verify", revokeFile, "--require-active"],
    { encoding: "utf8" },
  );
  if (stillActive.status === 0 || !stillActive.stdout.includes("revoked")) {
    fail(stillActive.stdout || "a revoked record was still treated as active");
  }

  await page.goto("http://127.0.0.1:4173", { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "Tampered" }).click();
  await text(page, "Tampered");
  await text(page, "Facts withheld");

  process.stdout.write(`smoke ok ${new Date().toISOString()}\n`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`smoke fail ${new Date().toISOString()} ${message}\n`);
  throw error;
} finally {
  await browser.close();
  for (const child of children) child.kill();
}

function dirWait() {
  return mkdtempSync(join(tmpdir(), "gatepass-aap-smoke-"));
}

function fail(message) {
  throw new Error(message);
}

async function up(url) {
  try {
    const response = await fetch(url);
    return response.ok;
  } catch {
    return false;
  }
}

async function waitFor(url) {
  for (let i = 0; i < 40; i += 1) {
    if (await up(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server did not start: ${url}`);
}

async function text(page, value) {
  const body = (await page.locator("body").innerText()).toLowerCase();
  if (!body.includes(value.toLowerCase())) throw new Error(`missing ${value}`);
}
