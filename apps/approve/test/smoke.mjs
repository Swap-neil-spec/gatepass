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
  await page.locator("[data-screen='queue']").waitFor();
  await page.getByRole("heading", { name: "Approvals waiting on you" }).waitFor();
  await shot(page, "approve_queue");

  await page.locator("[data-approval='wire-4401']").click();
  await page.locator("[data-screen='detail']").waitFor();
  await page.getByRole("heading", { name: "Send a wire of $250.00 to Synthetic Vendor." }).waitFor();
  await page.getByRole("button", { name: "Approve" }).waitFor();
  await page.getByRole("button", { name: "Deny" }).waitFor();
  await shot(page, "approve_detail");

  await page.goto(`${origin}/#approval=acats-4402`, { waitUntil: "networkidle" });
  await page.getByText("Opened from the email link. Push is off.").waitFor();
  await page.getByRole("heading", { name: /ACATS/ }).waitFor();
  await shot(page, "approve_email_link");

  const manifest = await (await fetch(`${origin}/manifest.webmanifest`)).json();
  if (manifest.display !== "standalone" || manifest.icons?.length !== 2) {
    throw new Error(`manifest ${JSON.stringify(manifest)}`);
  }

  await page.goto(`${origin}/`, { waitUntil: "networkidle" });
  await page.locator("[data-approval='wire-4401']").click();
  await page.getByRole("button", { name: "Approve" }).click();
  await page.locator("[data-screen='receipt']").waitFor({ timeout: 15000 });
  await page.locator("[data-decision='approve']").waitFor();
  await page.locator("[data-status='Valid']").waitFor();
  await page.locator("[data-status='Tampered']").waitFor();
  await page.locator("[data-status='Revoked']").waitFor();
  await page.locator("[data-status='Rejected']").waitFor();
  await shot(page, "approve_receipt");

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
  await page.locator("[data-approval='wire-4401']").click();
  await page.getByRole("button", { name: "Approve" }).click();
  await page.locator("[data-screen='receipt'][data-decision='approve']").waitFor({ timeout: 15000 });
  await page.locator("[data-status='Valid']").waitFor();
  await page.getByText("Checked offline.").waitFor();
  await shot(page, "approve_offline_receipt");

  await browser.close();
  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  const { copyFileSync } = await import("node:fs");
  for (const [name, file] of shots) copyFileSync(file, `/opt/cursor/artifacts/${name}.png`);
  console.log(`smoke ok ${[...shots.keys()].join(" ")}`);
} finally {
  preview.kill("SIGTERM");
}

async function shot(page, name) {
  const file = `/tmp/${name}.png`;
  await page.screenshot({ path: file, fullPage: true });
  shots.set(name, file);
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
