import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const port = 4177;
const origin = `http://localhost:${port}`;
const shots = new Map();

const preview = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
  cwd: new URL("..", import.meta.url),
  stdio: "ignore",
});

try {
  await waitFor(origin);
  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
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

  await page.goto(`${origin}/`, { waitUntil: "networkidle" });
  await page.locator("[data-guide='1']").waitFor();
  await page.getByRole("heading", { name: "An agent is asking" }).waitFor();
  await shot(page, "approve_after_guide");
  await page.getByRole("button", { name: "Next" }).click();
  await page.locator("[data-guide='2']").waitFor();
  await page.getByText("$250.01 is a different request.").waitFor();
  await page.getByRole("button", { name: "Next" }).click();
  await page.locator("[data-guide='3']").waitFor();
  await page.getByRole("button", { name: "Open the $250.00 wire" }).click();
  await page.locator("[data-screen='detail'][data-approval='wire-4401']").waitFor();
  await page.locator(".brand").click();
  await page.locator("[data-screen='queue']").waitFor();
  await page.getByRole("heading", { name: "Approvals waiting on you" }).waitFor();
  const cardHeight = await page.locator("[data-approval='wire-4401']").evaluate((node) => node.getBoundingClientRect().height);
  if (cardHeight < 44) throw new Error(`card tap target ${cardHeight}`);
  const contrast = await page.locator("[data-approval='wire-4401'] .amount").evaluate((node) => {
    const style = getComputedStyle(node);
    const parent = getComputedStyle(node.parentElement);
    return { color: style.color, background: parent.backgroundColor };
  });
  if (ratio(contrast.color, contrast.background) < 4.5) {
    throw new Error(`contrast ${contrast.color} on ${contrast.background}`);
  }
  await shot(page, "approve_queue");
  await shot(page, "approve_after_queue");
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.locator("html[data-theme='dark']").waitFor();
  await shot(page, "approve_after_dark");
  await page.getByRole("button", { name: "Switch to light theme" }).click();

  await page.locator("[data-approval='wire-4401']").click();
  await page.locator("[data-screen='detail']").waitFor();
  await page.getByRole("heading", { name: "Send a wire of $250.00 to Synthetic Vendor." }).waitFor();
  await page.getByRole("button", { name: "Approve this request" }).waitFor();
  await page.getByRole("button", { name: "Deny this request" }).waitFor();
  const actionHeight = await page.getByRole("button", { name: "Approve this request" }).evaluate((node) => node.getBoundingClientRect().height);
  if (actionHeight < 44) throw new Error(`approve tap target ${actionHeight}`);
  await shot(page, "approve_detail");
  await shot(page, "approve_after_detail");

  await page.goto(`${origin}/#approval=acats-4402`, { waitUntil: "networkidle" });
  await page.getByText("Opened from the email link. Push is off.").waitFor();
  await page.getByRole("heading", { name: /ACATS/ }).waitFor();
  await shot(page, "approve_email_link");

  const manifest = await (await fetch(`${origin}/manifest.webmanifest`)).json();
  if (manifest.display !== "standalone" || manifest.icons?.length !== 2) {
    throw new Error(`manifest ${JSON.stringify(manifest)}`);
  }

  await page.goto(`${origin}/`, { waitUntil: "networkidle" });
  await page.locator("[data-approval='payee-4408']").click();
  await finishCeremony(page, "Deny this request", "[data-screen='receipt'][data-decision='deny']");
  await page.getByRole("heading", { name: "Denied" }).waitFor();
  await shot(page, "approve_after_denied");
  await page.locator(".brand").click();
  await page.locator("[data-approval='payee-4408'][data-decision='deny']").waitFor();

  await page.locator("[data-approval='wire-4401']").click();
  await finishCeremony(page, "Approve this request", "[data-screen='receipt'][data-decision='approve']");
  await page.locator("[data-decision='approve']").waitFor();
  await page.locator("[data-status='Valid']").waitFor();
  await page.locator("[data-status='Tampered']").waitFor();
  await page.locator("[data-status='Revoked']").waitFor();
  await page.locator("[data-status='Rejected']").waitFor();
  await shot(page, "approve_receipt");
  await shot(page, "approve_after_receipt");

  await page.goto(`${origin}/`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.reload({ waitUntil: "networkidle" });
  await context.setOffline(true);
  await client.send("Network.enable");
  await client.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await page.goto(`${origin}/?offline=1`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Approvals waiting on you" }).waitFor();
  const offlineLine = page.getByText("The checker on this phone still runs.");
  try {
    await offlineLine.waitFor({ timeout: 5000 });
  } catch (error) {
    const online = await page.evaluate(() => navigator.onLine);
    const text = await page.locator("body").innerText();
    throw new Error(`offline banner missing online=${online}\n${text.slice(0, 500)}\n${error.message}`);
  }
  await shot(page, "approve_offline");
  await shot(page, "approve_after_offline");
  await page.locator("[data-approval='wire-4401']").click();
  await finishCeremony(page, "Approve this request", "[data-screen='receipt'][data-decision='approve']");
  await page.locator("[data-status='Valid']").waitFor();
  await page.getByText("Checked offline.").waitFor();
  await shot(page, "approve_offline_receipt");

  await context.setOffline(false);
  await client.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });

  const empty = await context.newPage();
  await empty.addInitScript(() => {
    sessionStorage.setItem("gp-approver-guide", "done");
    sessionStorage.setItem(
      "gp-approver-done",
      JSON.stringify({ "wire-4401": "approve", "acats-4402": "deny", "payee-4408": "approve" }),
    );
  });
  await empty.goto(`${origin}/`, { waitUntil: "networkidle" });
  await empty.locator("[data-state='empty']").waitFor();
  await empty.getByRole("heading", { name: "Nothing is waiting" }).waitFor();
  await shot(empty, "approve_after_empty");

  const broken = await context.newPage();
  await broken.addInitScript(() => sessionStorage.setItem("gp-approver-guide", "done"));
  await broken.goto(`${origin}/#approval=missing`, { waitUntil: "networkidle" });
  await broken.locator("[data-state='error']").waitFor();
  await broken.getByRole("alert").waitFor();
  await shot(broken, "approve_after_error");

  await browser.close();
  const artifactDir = process.env.GATEPASS_APPROVE_SMOKE_OUT || process.env.GATEPASS_SMOKE_OUT || "";
  const { copyFileSync } = await import("node:fs");
  if (artifactDir) {
    mkdirSync(artifactDir, { recursive: true });
    for (const [name, file] of shots) copyFileSync(file, `${artifactDir}/${name}.png`);
  }
  const docs = new URL("../docs/", import.meta.url);
  mkdirSync(docs, { recursive: true });
  const keep = {
    approve_after_guide: "guide.png",
    approve_after_queue: "queue.png",
    approve_after_detail: "detail.png",
    approve_after_receipt: "receipt.png",
  };
  for (const [name, file] of Object.entries(keep)) copyFileSync(shots.get(name), new URL(file, docs));
  try {
    mkdirSync("/opt/cursor/artifacts", { recursive: true });
    for (const [name, file] of shots) {
      const dest = `/opt/cursor/artifacts/${name}_production.png`;
      try {
        copyFileSync(file, dest);
      } catch {
        /* An earlier artifact with this name can be immutable. */
      }
    }
  } catch {
    /* Local smoke still passes when the artifact folder cannot be written. */
  }
  console.log(`smoke ok ${[...shots.keys()].join(" ")}`);
} finally {
  preview.kill("SIGTERM");
}

function ratio(foreground, background) {
  const left = channel(foreground);
  const right = channel(background);
  const lighter = Math.max(relative(left), relative(right));
  const darker = Math.min(relative(left), relative(right));
  return (lighter + 0.05) / (darker + 0.05);
}

function channel(color) {
  const match = color.match(/rgba?\(([^)]+)\)/);
  if (!match) throw new Error(`color ${color}`);
  return match[1].split(",").slice(0, 3).map((part) => Number(part.trim()) / 255);
}

function relative(rgb) {
  const values = rgb.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
}

async function shot(page, name) {
  const file = `/tmp/${name}.png`;
  await page.screenshot({ path: file, fullPage: true });
  shots.set(name, file);
}

async function finishCeremony(page, buttonName, selector) {
  const button = page.getByRole("button", { name: buttonName });
  let last = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await button.click();
    const receipt = page.locator(selector);
    const alert = page.locator("[role='alert']");
    const result = await Promise.race([
      receipt.waitFor({ timeout: 20000 }).then(() => "receipt"),
      alert.waitFor({ timeout: 20000 }).then(async () => `alert:${await alert.innerText()}`),
    ]).catch(async (error) => {
      const text = await page.locator("body").innerText();
      return `timeout:${error.message}\n${text.slice(0, 500)}`;
    });
    if (result === "receipt") return;
    last = result;
    if (String(result).startsWith("alert:")) break;
  }
  throw new Error(last);
}

async function waitFor(url) {
  const deadline = Date.now() + 20_000;
  let last = "starting";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
      last = String(response.status);
    } catch (error) {
      last = error instanceof Error ? error.message : "fetch failed";
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`preview did not start: ${last}`);
}
