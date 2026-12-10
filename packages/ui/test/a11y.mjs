import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..", "apps", "gates", "dist");
if (!existsSync(join(root, "index.html"))) {
  console.error(`Build the gates app before accessibility checks. Missing ${root}`);
  process.exit(1);
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  let pathname = decodeURIComponent(url.pathname);
  if (pathname.endsWith("/")) pathname += "index.html";
  const file = normalize(join(root, pathname.replace(/^\/+/, "")));
  if (!file.startsWith(root)) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const chrome = process.env.CHROME_PATH || (existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined);
const browser = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
const context = await browser.newContext();
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const targets = [
  { path: "/", name: "gates", wait: "#check-sample" },
  { path: "/#use/payments", name: "payments", wait: "#usecase-heading" },
  { path: "/#mandate/widened", name: "mandate", wait: ".gp-node" },
  { path: "/#verifier", name: "verifier", wait: "#receipt" },
  { path: "/approval.html", name: "approval", wait: "h1" },
  { path: "/evidence.html", name: "evidence", wait: "h1" },
];
const themes = ["light", "dark"];
const widths = [1280, 360];
const failures = [];
const summary = [];

for (const theme of themes) {
  for (const width of widths) {
    for (const target of targets) {
      const page = await context.newPage();
      await page.setViewportSize({ width, height: width < 700 ? 780 : 900 });
      await page.addInitScript((value) => {
        localStorage.setItem("gates-theme", value);
      }, theme);
      const response = await page.goto(`http://127.0.0.1:${port}${target.path}`, { waitUntil: "networkidle" });
      if (!response || response.status() >= 400) {
        failures.push({ name: target.name, theme, width, error: `HTTP ${response?.status()}` });
        await page.close();
        continue;
      }
      await page.waitForSelector(target.wait, { timeout: 10000 });
      const result = await new AxeBuilder({ page }).withTags(tags).analyze();
      summary.push({ name: target.name, theme, width, violations: result.violations.length });
      if (result.violations.length > 0) {
        failures.push({
          name: target.name,
          theme,
          width,
          violations: result.violations.map((item) => ({
            id: item.id,
            impact: item.impact,
            help: item.help,
            nodes: item.nodes.slice(0, 3).map((node) => node.target.join(" ")),
          })),
        });
      }
      await page.close();
    }
  }
}

const palette = await context.newPage();
await palette.setViewportSize({ width: 1280, height: 900 });
await palette.addInitScript(() => localStorage.setItem("gates-theme", "light"));
await palette.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
await palette.waitForSelector("#check-sample");
await palette.keyboard.press("Control+K");
await palette.waitForSelector("[role='dialog']");
const paletteResult = await new AxeBuilder({ page: palette }).withTags(tags).analyze();
summary.push({ name: "palette", theme: "light", width: 1280, violations: paletteResult.violations.length });
if (paletteResult.violations.length > 0) {
  failures.push({
    name: "palette",
    theme: "light",
    width: 1280,
    violations: paletteResult.violations.map((item) => ({ id: item.id, impact: item.impact, help: item.help })),
  });
}

await browser.close();
server.close();
const report = { summary, failures };
console.log(JSON.stringify(report, null, 2));
if (failures.length > 0) process.exit(1);
