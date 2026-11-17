import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Window } from "happy-dom";
import { approvalMain } from "./approval.js";
import { evidenceMain } from "./evidence.js";
import { renderDocument } from "./shell.js";
import { sampleApproval, sampleEvidence } from "./sample.js";

export function packageRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i += 1) {
    const pkgPath = join(dir, "package.json");
    if (existsSync(pkgPath)) {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { name?: string };
      if (pkg.name === "@gatepass/ui") return dir;
    }
    dir = dirname(dir);
  }
  throw new Error("Could not find the design system package.");
}

export function readTokensCss(): string {
  return readFileSync(join(packageRoot(), "src/ui.css"), "utf8");
}

export function approvalHtmlPath(): string {
  return join(packageRoot(), "..", "..", "apps", "gates", "approval.html");
}

export function evidenceHtmlPath(): string {
  return join(packageRoot(), "..", "..", "apps", "gates", "evidence.html");
}

function documentHtml(fill: (doc: Document) => void): string {
  const win = new Window();
  const doc = win.document as unknown as Document;
  fill(doc);
  return `<!doctype html>\n${doc.documentElement.outerHTML}\n`;
}

export function approvalDocument(css: string): string {
  return documentHtml((doc) => {
    renderDocument(doc, css, {
      title: "Review transfer",
      description: "Review the payee, amount, account, and tool before approving or denying a transfer.",
      current: "approval",
      footer: sampleApproval.footer,
      main: approvalMain(doc, sampleApproval),
    });
  });
}

export function evidenceDocument(css: string): string {
  return documentHtml((doc) => {
    renderDocument(doc, css, {
      title: "Evidence report",
      description: "A report of decision records with verdicts, amounts, tools, and sample hashes.",
      current: "evidence",
      footer: sampleEvidence.footer,
      main: evidenceMain(doc, sampleEvidence),
    });
  });
}
