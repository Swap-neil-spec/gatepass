import { writeFileSync } from "node:fs";
import { approvalDocument, approvalHtmlPath, evidenceDocument, evidenceHtmlPath, readTokensCss } from "../src/templates/pages.js";

const css = readTokensCss();
writeFileSync(approvalHtmlPath(), approvalDocument(css));
writeFileSync(evidenceHtmlPath(), evidenceDocument(css));
