import { createServer } from "node:http";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const port = 4197;
const origin = "http://localhost:" + port;

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".md": "text/markdown; charset=utf-8",
};

function listFiles(dir, prefix = "") {
  const files = new Map();
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? prefix + "/" + entry.name : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      for (const [key, value] of listFiles(full, rel)) files.set(key, value);
    } else if (entry.isFile()) {
      files.set("/" + rel, full);
    }
  }
  return files;
}

if (!existsSync(dist)) {
  const { spawnSync } = await import("node:child_process");
  const built = spawnSync("npm", ["run", "build"], { cwd: root, stdio: "inherit" });
  if (built.status !== 0) throw new Error("www build failed before journeys");
}

const published = listFiles(dist);

function fileFor(urlPath) {
  let clean = decodeURIComponent(urlPath.split("?")[0].split("#")[0]);
  if (!clean.startsWith("/")) clean = "/" + clean;
  if (clean.includes("..")) return null;
  if (clean.endsWith("/")) clean += "index.html";
  if (published.has(clean)) return published.get(clean);
  if (published.has(clean + ".html")) return published.get(clean + ".html");
  if (published.has(clean + "/index.html")) return published.get(clean + "/index.html");
  return null;
}

const server = createServer((req, res) => {
  const ref = String(req.headers.referer || "");
  let url = req.url || "/";
  if (ref.includes("/_hosts/verify/") && !url.startsWith("/_hosts/")) url = "/_hosts/verify" + url;
  if (ref.includes("/_hosts/signup/") && !url.startsWith("/_hosts/")) url = "/_hosts/signup" + url;
  const file = fileFor(url);
  if (!file) {
    res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
    res.end(readFileSync(join(dist, "404.html")));
    return;
  }
  res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
});

await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function skip(page) {
  const btn = page.getByRole("button", { name: "Skip the introduction" });
  if (await btn.count()) {
    try { await btn.click({ timeout: 1500 }); } catch {}
  }
}

try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  await page.goto(origin + "/", { waitUntil: "networkidle" });
  await skip(page);
  await page.getByRole("button", { name: "Copy install line" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copied, "npx gatepass-verify --sample");
  const readme = readFileSync(join(root, "../../README.md"), "utf8");
  assert.match(readme, /npx gatepass-verify --sample/);
  for (const name of ["Star on GitHub", "Approve an example request", "Request access"]) {
    assert.ok(await page.getByRole("link", { name }).count(), name);
  }
  assert.ok(await page.getByRole("link", { name: "Contributing guide" }).count());
  assert.ok(await page.getByRole("link", { name: "Good first issues" }).count());
  assert.ok(await page.getByRole("link", { name: "Discussions" }).count());

  const approve = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const phone = await approve.newPage();
  const client = await approve.newCDPSession(phone);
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
  await phone.goto(origin + "/approve/", { waitUntil: "networkidle" });
  await skip(phone);
  assert.ok(await phone.locator("nav.product-nav").count());
  await phone.locator("button.queue-card").first().click();
  await phone.getByRole("button", { name: "Approve this request" }).click();
  await phone.getByRole("link", { name: "Open in verify" }).waitFor({ timeout: 10000 });
  const href = await phone.getByRole("link", { name: "Open in verify" }).getAttribute("href");
  assert.ok(href && href.startsWith("https://verify.usegatepass.com/#gp="));
  const verifyPage = await approve.newPage();
  await verifyPage.goto(origin + "/_hosts/verify/" + href.slice(href.indexOf("#")), { waitUntil: "networkidle" });
  await verifyPage.waitForTimeout(600);
  const verdict = await verifyPage.locator("body").innerText();
  if (!/Valid/.test(verdict)) {
    console.error("verify url", verifyPage.url(), "status text", JSON.stringify(verdict.slice(0, 300)), "html", (await verifyPage.content()).slice(0, 300));
  }
  assert.match(verdict, /Valid/);

  await phone.goto(origin + "/approve/", { waitUntil: "networkidle" });
  await skip(phone);
  await phone.locator("button.queue-card").first().click();
  await phone.getByRole("button", { name: "Deny this request" }).click();
  await phone.getByRole("heading", { name: "Denied" }).waitFor({ timeout: 10000 });

  const signup = await context.newPage();
  await signup.goto(origin + "/_hosts/signup/", { waitUntil: "networkidle" });
  await signup.getByRole("radio", { name: "Finance" }).click();
  assert.equal(await signup.getByRole("radio", { name: "Finance" }).getAttribute("aria-checked"), "true");
  await signup.getByRole("button", { name: "Request access" }).click();
  await signup.getByText("Enter a valid email. Nothing was saved.").waitFor();
  await signup.locator("input[type=email]").fill("not-an-email");
  await signup.getByRole("button", { name: "Request access" }).click();
  await signup.getByText("Enter a valid email. Nothing was saved.").waitFor();

  for (const path of ["/guard/", "/trust/", "/verify/", "/signup/", "/early-access/"]) {
    const res = await page.goto(origin + path, { waitUntil: "networkidle" });
    assert.equal(res?.status(), 200, path);
    assert.ok(await page.locator('link[rel="icon"]').count(), path + " favicon");
  }
  const missing = await page.goto(origin + "/missing-page", { waitUntil: "networkidle" });
  assert.equal(missing?.status(), 404);
  assert.ok(await page.getByRole("link", { name: "Go to the home page" }).count());
  assert.ok(await page.locator('link[rel="icon"]').count());

  console.log("journeys ok");
} finally {
  await browser.close();
  server.close();
}
