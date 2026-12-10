import { readFileSync } from "node:fs";
import { join } from "node:path";
import { toolsInRestrictedClass } from "@gatepass/kit";
import type { EvidenceQuery } from "./pack.js";

export const FINRA_2027_AI_URL =
  "https://www.finra.org/rules-guidance/guidance/reports/2027-finra-annual-regulatory-oversight-report/ai";
export const FINRA_2027_PDF_URL = "https://www.finra.org/sites/default/files/2026-12/2027-annual-regulatory-oversight-report.pdf";
export const FINRA_2027_CYBER_URL =
  "https://www.finra.org/rules-guidance/guidance/reports/2027-finra-annual-regulatory-oversight-report/cybersecurity";
export const FINRA_2027_CLAIM = "mapped to FINRA's 2027 Oversight Report effective practices";

export const FINRA_2027_QUOTES = {
  agents:
    "Many firms are also beginning to use AI agents\u2014systems capable of autonomously completing single or multi-step tasks on behalf of users with minimal human intervention.",
  risks:
    "Regardless of their specific use case, AI agents that can complete single or multi-step tasks with minimal or no human validation introduce risks that include unexplained decisions, scope creep (an agent gradually expanding its actions beyond its originally defined parameters), data misuse, compounding hallucination errors and regulatory noncompliance\u2014risks that may be compounded by limited auditability.",
  boundaries:
    "Defining System Access Boundaries: Working with technology staff to establish what systems and data AI agents can and cannot access; starting with very limited access and expanding only as the firm gains confidence, while ensuring AI cannot reach trading, payment or account modification systems.",
  limits:
    "Setting Action Limits and Approval Requirements: Determining what actions AI agents can take without pre-approval versus what requires explicit human authorization; establishing thresholds based on the agent\u2019s access and authority to gather data, decide and act while ensuring that all agent activities remain subject to appropriate human oversight and supervisory review.",
  records:
    "Maintaining Detailed Activity Records: Ensuring AI agent actions are logged with sufficient detail to reconstruct what happened and why; evaluating how the firm could use these records for oversight and quality assurance.",
  shutdown:
    "Establishing Override and Shutdown Procedures: Developing clear procedures for immediately suspending AI agent operations if concerning behavior emerges; defining what situations warrant suspension and who has authority to make that decision.",
  phased:
    "Phased Implementation: Initially deploying AI agents with a higher level of human review; determining how autonomy can be expanded gradually based on demonstrated performance, documented assessment of readiness and clear criteria for when additional independence is appropriate.",
  aiFraud:
    "threat actors exploiting AI\u2019s ease of use and wide range of applications to enhance their cyber-enabled crimes, for example, by:",
  deepfake: "generating fake content (e.g., imposter sites, false identification documents, deepfake audio and video)",
} as const;

const COMPLIANT = /\bFINRA[-\s]+compliant\b/i;

const SCENARIO: Record<string, string> = {
  narrow_read: "Narrow read. Not a restricted class.",
  deny_without_dr: "Denied. No human Decision Record.",
  approve_exact: "Approved for these exact arguments.",
  drift_rejected: "Drifted arguments rejected.",
  revocation: "Kill switch recorded.",
  kill_switch: "Later call stopped by the kill switch.",
};

export interface FinraCall {
  at: string;
  tool: string;
  scenario: string;
  reason: string;
  result: string;
  approverId: string | null;
  systemClass: string | null;
  caseRef: string;
}

export function finra2027Files(query: EvidenceQuery): { machine: Record<string, unknown>; markdown: string } {
  const calls = callsInWindow(query);
  const touched = toolsInRestrictedClass(query.desk.playbook.tools);
  const machine: Record<string, unknown> = {
    kind: "gatepass.finra-2027-crosswalk",
    profile: "finra-2027",
    sample: true,
    synthetic: true,
    claim: FINRA_2027_CLAIM,
    limit:
      "This file is a map of effective practices. It is not a certification, not a FINRA program, and not a statement that a practice is met. The customer firm, if it is a broker-dealer or an RIA, stays the regulated entity.",
    published: "2026-12-07",
    source: {
      title: "2027 FINRA Annual Regulatory Oversight Report",
      section: "Artificial Intelligence: Continuing and Emerging Trends",
      subsection: "AI Agents",
      url: FINRA_2027_AI_URL,
      pdf: FINRA_2027_PDF_URL,
    },
    quotes: FINRA_2027_QUOTES,
    restrictedSystemClasses: [
      { id: "trading", reportWording: "trading" },
      { id: "payment", reportWording: "payment" },
      { id: "account_modification", reportWording: "account modification" },
    ],
    permitTouches: touched,
    rule: "A call to a tool in trading, payment, or account_modification is denied unless an exact-arg human Decision Record approves that call. Drifted arguments are rejected. A revocation stops a later call.",
    rows: [
      {
        practice: "Defining System Access Boundaries",
        quote: FINRA_2027_QUOTES.boundaries,
        bundle: ["scope.json", "agent.json"],
        fields: ["playbook.tools", "permit.tools", "restrictedSystemClass"],
      },
      {
        practice: "Setting Action Limits and Approval Requirements",
        quote: FINRA_2027_QUOTES.limits,
        bundle: ["activity.json"],
        fields: ["approverId", "approverLabel", "argsHash", "actionHash"],
      },
      {
        practice: "Maintaining Detailed Activity Records",
        quote: FINRA_2027_QUOTES.records,
        bundle: ["activity.json", "receipts/"],
        fields: ["decisions", "outcomes", "receipts"],
      },
      {
        practice: "Establishing Override and Shutdown Procedures",
        quote: FINRA_2027_QUOTES.shutdown,
        bundle: ["revocations.json", "activity.json"],
        fields: ["revocations", "revokeStatus"],
      },
    ],
    phasedImplementation: {
      quote: FINRA_2027_QUOTES.phased,
      mapped: false,
      note: "The report lists phased implementation. This bundle does not score a rollout phase.",
    },
    booksAndRecords: {
      file: "finra-columns.json",
      rule3260Kept: true,
      note: "The Rule 3260 row stays in finra-columns.json. This crosswalk does not replace it. It is not a FINRA 3260 program.",
    },
    deepfake: {
      section: "Cybersecurity and Cyber-Enabled Fraud",
      url: FINRA_2027_CYBER_URL,
      quotes: [FINRA_2027_QUOTES.aiFraud, FINRA_2027_QUOTES.deepfake],
      gatepass: "This bundle does not detect deepfakes or other AI-enabled fraud.",
    },
    calls,
  };
  return { machine, markdown: summary(query, calls, touched) };
}

function sameOfficialPage(value: string, expected: string): boolean {
  try {
    const left = new URL(value);
    const right = new URL(expected);
    return (
      left.protocol === right.protocol &&
      left.hostname === right.hostname &&
      left.pathname === right.pathname &&
      left.search === right.search &&
      left.hash === right.hash
    );
  } catch {
    return false;
  }
}

function markdownCites(markdown: string, expected: string): boolean {
  const links = markdown.match(/https:\/\/[^\s)>]+/g) ?? [];
  return links.some((link) => sameOfficialPage(link, expected));
}

export function checkFinra2027Bundle(dir: string, names: string[]): string[] {
  if (!names.includes("finra-2027.json") && !names.includes("FINRA-2027.md")) return [];
  const errors: string[] = [];
  if (!names.includes("finra-2027.json") || !names.includes("FINRA-2027.md")) errors.push("finra_2027_pair");
  if (!names.includes("finra-columns.json")) errors.push("finra_3260_missing");
  const columns = names.includes("finra-columns.json")
    ? (JSON.parse(readFileSync(join(dir, "finra-columns.json"), "utf8")) as { rule3260?: string })
    : {};
  if (!columns.rule3260?.includes("3260")) errors.push("finra_3260_missing");
  const markdown = names.includes("FINRA-2027.md") ? readFileSync(join(dir, "FINRA-2027.md"), "utf8") : "";
  const machine = names.includes("finra-2027.json")
    ? (JSON.parse(readFileSync(join(dir, "finra-2027.json"), "utf8")) as {
        claim?: string;
        source?: { url?: string };
        quotes?: Record<string, string>;
      })
    : {};
  const packed = JSON.stringify(machine);
  if (COMPLIANT.test(markdown) || COMPLIANT.test(packed)) errors.push("finra_2027_claim_language");
  if (!markdown.includes("SYNTHETIC") || !markdown.includes("No customers")) errors.push("finra_2027_label");
  if (!markdown.includes(FINRA_2027_CLAIM) || machine.claim !== FINRA_2027_CLAIM) errors.push("finra_2027_claim");
  if (!markdownCites(markdown, FINRA_2027_AI_URL) || !sameOfficialPage(machine.source?.url ?? "", FINRA_2027_AI_URL)) {
    errors.push("finra_2027_source");
  }
  for (const quote of Object.values(FINRA_2027_QUOTES)) {
    if (!markdown.includes(quote) || !packed.includes(quote)) errors.push("finra_2027_quote");
  }
  const activity = JSON.parse(readFileSync(join(dir, "activity.json"), "utf8")) as {
    decisions?: Array<{ scenario?: string; record?: { result?: string } }>;
  };
  const scenarios = new Set((activity.decisions ?? []).map((row) => row.scenario));
  for (const name of ["deny_without_dr", "approve_exact", "drift_rejected", "kill_switch"]) {
    if (!scenarios.has(name)) errors.push(`finra_2027_${name}`);
  }
  const scope = JSON.parse(readFileSync(join(dir, "scope.json"), "utf8")) as {
    restrictedSystemClass?: { permitTouches?: Array<{ systemClass?: string }> };
  };
  const classes = new Set((scope.restrictedSystemClass?.permitTouches ?? []).map((row) => row.systemClass));
  for (const name of ["trading", "payment", "account_modification"]) {
    if (!classes.has(name)) errors.push("finra_2027_class");
  }
  const revocations = JSON.parse(readFileSync(join(dir, "revocations.json"), "utf8")) as { revocations?: unknown[] };
  if (!revocations.revocations?.length) errors.push("finra_2027_shutdown");
  if (!(activity.decisions ?? []).some((row) => row.record?.result === "revoked")) errors.push("finra_2027_shutdown");
  return errors;
}

function callsInWindow(query: EvidenceQuery): FinraCall[] {
  return query.desk.decisions
    .filter((row) => row.record.agentId === query.agentId && inRange(row.record.at, query.from, query.to))
    .map((row) => ({
      at: row.record.at,
      tool: row.record.tool,
      scenario: row.scenario ?? "",
      reason: row.reason ?? "",
      result: row.record.result,
      approverId: row.record.approverId,
      systemClass: row.systemClass ?? null,
      caseRef: row.record.caseRef,
    }));
}

function summary(
  query: EvidenceQuery,
  calls: FinraCall[],
  touched: Array<{ name: string; systemClass: string }>,
): string {
  const touchLine =
    touched.length === 0
      ? "This permit does not list a tool in trading, payment, or account modification."
      : touched.map((tool) => `${tool.name} (${classLabel(tool.systemClass)})`).join("; ");
  const lines = [
    "# FINRA 2027 crosswalk",
    "",
    "SYNTHETIC. Sample data. No customers. No client records.",
    "",
    `This directory is ${FINRA_2027_CLAIM}. It is not a certification, not a FINRA program, and not a statement that a practice is met. The customer firm, if it is a broker-dealer or an RIA, stays the regulated entity.`,
    "",
    "Source. 2027 FINRA Annual Regulatory Oversight Report, published 7 December 2026. Section: Artificial Intelligence: Continuing and Emerging Trends. Subsection: AI Agents.",
    "",
    FINRA_2027_AI_URL,
    "",
    `PDF: ${FINRA_2027_PDF_URL}`,
    "",
    "## Confirmed text",
    "",
    "The sentences below are copied from that section.",
    "",
    `> ${FINRA_2027_QUOTES.agents}`,
    "",
    `> ${FINRA_2027_QUOTES.risks}`,
    "",
    `> ${FINRA_2027_QUOTES.boundaries}`,
    "",
    `> ${FINRA_2027_QUOTES.limits}`,
    "",
    `> ${FINRA_2027_QUOTES.records}`,
    "",
    `> ${FINRA_2027_QUOTES.shutdown}`,
    "",
    `> ${FINRA_2027_QUOTES.phased}`,
    "",
    "Phased implementation is in that list. This bundle does not score a rollout phase.",
    "",
    "## Map",
    "",
    "| Practice | Bundle | What this sample shows |",
    "| --- | --- | --- |",
    `| Defining System Access Boundaries | scope.json, agent.json | The playbook and the signed permit name the tools. Restricted classes on this permit: ${touchLine}. |`,
    "| Setting Action Limits and Approval Requirements | activity.json | A restricted-class call is denied when no human Decision Record approves those arguments. An approval names the approver and binds argsHash. A different argument is rejected. |",
    "| Maintaining Detailed Activity Records | activity.json, receipts/ | Every call in the window is a Decision Record. Each exact-arg approval also has an outcome receipt. A denial is the Decision Record of that denial. |",
    "| Establishing Override and Shutdown Procedures | revocations.json | A revocation is the kill switch. A later call with the previously approved arguments is denied. |",
    "",
    "The report says to ensure AI cannot reach trading, payment or account modification systems. This permit lists tools in those classes so the deny, approve, drift, and kill-switch path can be checked. A flag plus a human Decision Record is not the same thing as keeping the agent off those systems.",
    "",
    `The machine class account_modification is the report's "account modification".`,
    "",
    "## Calls",
    "",
    `Agent ${query.agentId}. From ${query.from} to ${query.to}. Nothing was sent. Results would_have_sent are shadow records.`,
    "",
    "| Time | Call | Class | Result | Approver |",
    "| --- | --- | --- | --- | --- |",
    ...calls.map((call) => {
      const label = SCENARIO[call.scenario] ?? call.scenario;
      const approver = call.approverId ?? "none";
      return `| ${call.at} | ${label} ${call.tool} | ${classLabel(call.systemClass)} | ${call.result} | ${approver} |`;
    }),
    "",
    "## Books and records",
    "",
    "finra-columns.json still carries the Rule 3260 row and the other books-and-records rows. That file is not a FINRA 3260 program, not a 17a-4 opinion, and not a FINRA 3110 program. regulator-columns.json is the generic five-question map.",
    "",
    "## Deepfakes",
    "",
    "The cybersecurity section of the same report, not the AI-agent list, describes AI-enabled fraud. Two clauses from that section:",
    "",
    `> ${FINRA_2027_QUOTES.aiFraud}`,
    "",
    `> ${FINRA_2027_QUOTES.deepfake}`,
    "",
    FINRA_2027_CYBER_URL,
    "",
    "This bundle does not detect deepfakes or other AI-enabled fraud.",
    "",
    "SYNTHETIC. No customers. No client records.",
  ];
  return lines.join("\n");
}

function classLabel(value: string | null): string {
  if (value === "account_modification") return "account modification";
  if (!value) return "none";
  return value;
}

function inRange(stamp: string, from: string, to: string): boolean {
  const day = stamp.slice(0, 10);
  return day >= from && day <= to;
}
