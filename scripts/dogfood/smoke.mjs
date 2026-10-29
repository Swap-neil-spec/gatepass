import { spawn } from "node:child_process";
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

  await page.goto("http://127.0.0.1:4175", { waitUntil: "networkidle" });
  await page.locator("#email").fill(`ops-${Date.now()}@firm.example`);
  await page.getByRole("button", { name: "Request access" }).click();
  await page.getByText("You're on the list.").waitFor({ timeout: 8000 });
  await text(page, "Next: check a signed receipt.");

  await page.goto("http://127.0.0.1:4174", { waitUntil: "networkidle" });
  await text(page, "need a person");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  const banner = page.locator("[data-decision-record]");
  await banner.waitFor();
  const recordId = await banner.getAttribute("data-record-id");
  const revoke = await banner.getAttribute("data-revoke");
  const policy = await banner.getAttribute("data-policy");
  if (!recordId?.startsWith("dr_tier_")) fail(`decision record id missing: ${recordId}`);
  if (revoke !== "active") fail(`revoke status ${revoke}`);
  if (policy !== "2026-10-28") fail(`policy version ${policy}`);
  await text(page, "Would have sent");

  await page.goto("http://127.0.0.1:4173", { waitUntil: "networkidle" });
  await text(page, "Verified. Arguments bound. Not revoked.");
  await page.getByRole("tab", { name: "Decision record" }).click();
  await text(page, "dr_sample_acat");
  await text(page, "Not revoked");

  await page.goto("http://127.0.0.1:4174", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Revoke drafter-02" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click();
  await text(page, "no longer has authority");

  await page.goto("http://127.0.0.1:4173", { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "Tampered" }).click();
  await text(page, "Invalid");
  await text(page, "facts are withheld");

  process.stdout.write(`smoke ok ${new Date().toISOString()}\n`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`smoke fail ${new Date().toISOString()} ${message}\n`);
  throw error;
} finally {
  await browser.close();
  for (const child of children) child.kill();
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
