import { mkdirSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { execSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { getVerifyBackend, publicKeyHex, randomBytes, setVerifyBackend, signText, verifyText, type VerifyBackend } from "@gatepass/receipt";
import { SqliteStore } from "@gatepass/store";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { issueDecision } from "@gatepass/receipt";
import { loadPolicy } from "../open/packages/guard/src/policy.js";
import { createGuard } from "../open/packages/guard/src/proxy.js";

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1]! : fallback;
}

const backends = arg("--backend", "noble,node-crypto").split(",") as Array<"noble" | "node-crypto">;
const samples = Number(arg("--samples", "100000"));
const warmup = 1000;
const key = randomBytes(32);
const text = "gatepass-latency";
const signature = signText(text, key);
const pub = publicKeyHex(key);

function percentile(sorted: number[], p: number): number {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index]!;
}

function measure(label: string, backend: string, durability: string, fn: () => void) {
  for (let i = 0; i < warmup; i += 1) fn();
  const times: number[] = [];
  const started = performance.now();
  for (let i = 0; i < samples; i += 1) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  const elapsed = performance.now() - started;
  times.sort((a, b) => a - b);
  return {
    label,
    backend,
    durability,
    samples,
    warmup,
    p50: percentile(times, 50),
    p95: percentile(times, 95),
    p99: percentile(times, 99),
    p999: percentile(times, 99.9),
    max: times[times.length - 1]!,
    throughput: samples / (elapsed / 1000),
  };
}

const rows = [];
for (const backend of backends) {
  const mapped: VerifyBackend = backend === "noble" ? "noble" : "node-crypto";
  setVerifyBackend(mapped);
  rows.push(measure("verify-only", mapped, "n/a", () => {
    if (!verifyText(text, signature, pub)) throw new Error("verify");
  }));
}

const dir = mkdtempSync(join(tmpdir(), "gatepass-bench-"));
const store = new SqliteStore(join(dir, "bench.db"));
let n = 0;
const spendTimes: number[] = [];
for (let i = 0; i < warmup; i += 1) await store.spendReceipt(`sha256:warm${i}`, "rec");
const spendStart = performance.now();
for (let i = 0; i < Math.min(samples, 5000); i += 1) {
  const t0 = performance.now();
  await store.spendReceipt(`sha256:spend${n}`, "rec");
  spendTimes.push(performance.now() - t0);
  n += 1;
}
spendTimes.sort((a, b) => a - b);
rows.push({
  label: "atomic-spend",
  backend: "sqlite",
  durability: "wal",
  samples: spendTimes.length,
  warmup,
  p50: percentile(spendTimes, 50),
  p95: percentile(spendTimes, 95),
  p99: percentile(spendTimes, 99),
  p999: percentile(spendTimes, 99.9),
  max: spendTimes[spendTimes.length - 1]!,
  throughput: spendTimes.length / ((performance.now() - spendStart) / 1000),
});
await store.close();

const gatedSamples = Math.min(samples, 2000);
rows.push(await measureGated("gated-allow", gatedSamples, false));
rows.push(await measureGated("gated-approved", gatedSamples, true));

const sha = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
const report = {
  measuredAt: "2026-12-19",
  label: "Measured",
  node: process.version,
  cpu: cpus()[0]?.model ?? "unknown",
  commit: sha,
  command: `npm run bench:latency -- --backend ${backends.join(",")} --samples ${samples}`,
  baseline: {
    label: "Measured",
    date: "2026-11-11",
    gatedNonRiskyP50Ms: "9.6 to 9.9",
    nobleVerifyMs: 1.549,
    nodeCryptoVerifyMs: 0.121,
  },
  target: {
    label: "Target",
    verifyOnlyP99Ms: 1,
    gatedAutomatedP50Ms: 9.6,
  },
  rows,
};

mkdirSync("bench", { recursive: true });
writeFileSync("bench/latency.json", `${JSON.stringify(report, null, 2)}\n`);
const md = [
  "# Latency report",
  "",
  `Measured 2026-12-19. Node ${process.version}. CPU ${report.cpu}. Commit ${sha}.`,
  `Command: \`${report.command}\`.`,
  "",
  "Baseline Measured Nov 11, 2026: gated non-risky p50 9.6 to 9.9 ms; Ed25519 verify @noble/ed25519 1.549 ms vs node:crypto 0.121 ms.",
  "Target: verify-only p99 under 1 ms in Node; gated automated path p50 clearly below 9.6 ms.",
  "",
  "| Scenario | Backend | Durability | Samples | Warmup | p50 ms | p95 ms | p99 ms | p99.9 ms | max ms | throughput/s | Label |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ...rows.map((row) => `| ${row.label} | ${row.backend} | ${row.durability} | ${row.samples} | ${row.warmup} | ${row.p50.toFixed(4)} | ${row.p95.toFixed(4)} | ${row.p99.toFixed(4)} | ${row.p999.toFixed(4)} | ${row.max.toFixed(4)} | ${row.throughput.toFixed(1)} | Measured |`),
  "",
];
const nodeRow = rows.find((row) => row.label === "verify-only" && row.backend === "node-crypto");
if (nodeRow && nodeRow.p99 >= 1) md.push(`Target miss: node-crypto verify-only p99 ${nodeRow.p99.toFixed(4)} ms is not under 1 ms.`);
else if (nodeRow) md.push(`Target met: node-crypto verify-only p99 ${nodeRow.p99.toFixed(4)} ms is under 1 ms.`);
md.push(  "");
const allowRow = rows.find((row) => row.label === "gated-allow");
const approvedRow = rows.find((row) => row.label === "gated-approved");
if (allowRow) {
  const delta = allowRow.p50 - 9.6;
  md.push(`Gated allow path p50 ${allowRow.p50.toFixed(4)} ms compared with the Nov 11 baseline of 9.6 to 9.9 ms. Difference versus 9.6 ms: ${delta.toFixed(4)} ms.`);
  if (allowRow.p50 < 9.6) md.push(`Target met: gated allow p50 ${allowRow.p50.toFixed(4)} ms is below 9.6 ms.`);
  else md.push(`Target miss: gated allow p50 ${allowRow.p50.toFixed(4)} ms is not below 9.6 ms.`);
}
if (approvedRow) md.push(`Gated approved path p50 ${approvedRow.p50.toFixed(4)} ms, p95 ${approvedRow.p95.toFixed(4)} ms, p99 ${approvedRow.p99.toFixed(4)} ms, p99.9 ${approvedRow.p999.toFixed(4)} ms. Human approval wait is not included.`);
md.push(`Gated samples are ${gatedSamples} after ${warmup} warmup calls. Verify-only samples remain ${samples}.`);
writeFileSync("bench/latency.md", `${md.join("\n")}\n`);
process.stdout.write(`${JSON.stringify(report.rows)}\n`);

async function measureGated(label: string, count: number, approved: boolean) {
  const policy = loadPolicy(JSON.stringify({
    version: "2026-12-19",
    default: "approve",
    whenDestructiveHint: "approve",
    whenReadOnlyHint: "allow",
    tools: { get_balance: "allow", send_wire: "approve" },
  }));
  const guard = createGuard({
    policy,
    upstream: {
      async listTools() {
        return [
          { name: "get_balance", annotations: { readOnlyHint: true, destructiveHint: false } },
          { name: "send_wire", annotations: { readOnlyHint: false, destructiveHint: true } },
        ];
      },
      async callTool(name) {
        return { content: [{ type: "text", text: name }] };
      },
    },
  });
  const client = new Client({ name: "bench", version: "0.1.0" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1/guard"), { fetch: (url, init) => guard.fetch(new Request(url, init)) }));
  const tool = approved ? "send_wire" : "get_balance";
  const callArgs = approved ? { amount: "1.00", currency: "USD" } : { account: "SYN-1" };
  const signingKey = randomBytes(32);
  const receipts = approved
    ? Array.from({ length: warmup + count }, (_, index) =>
        issueDecision({
          id: `rec-bench-${index}`,
          receiptId: `rcpt-bench-${index}`,
          action: { firmId: "sample-bd", agentId: "agent-desk", permitId: "permit-wire", tool, args: callArgs },
          caseRef: "WIRE-4401",
          approverId: "approver-ops",
          approverLabel: "J. Rivera",
          decision: "approve",
          at: "2026-12-11T16:20:00.000Z",
          privateKey: signingKey,
          namespaceId: "gatepass",
          profileId: "mcp-approval",
          playbookId: "mcp-exact",
          playbookVersion: "2026-12-11",
          policyId: "mcp-exact",
          policyVersion: "2026-12-11",
          presence: "ed25519_local",
        }),
      )
    : [];
  const once = async (index: number) => {
    if (!approved) {
      const result = await client.callTool({ name: tool, arguments: callArgs });
      if (result.isError) throw new Error("gated allow failed");
      return;
    }
    const result = await client.callTool({ name: tool, arguments: callArgs, _meta: { "com.usegatepass/receipt": receipts[index] } });
    if (result.isError) throw new Error("gated approved failed");
  };
  for (let i = 0; i < warmup; i += 1) await once(i);
  const times: number[] = [];
  const started = performance.now();
  for (let i = 0; i < count; i += 1) {
    const t0 = performance.now();
    await once(warmup + i);
    times.push(performance.now() - t0);
  }
  const elapsed = performance.now() - started;
  await client.close();
  times.sort((a, b) => a - b);
  return {
    label,
    backend: "node-crypto",
    durability: "memory",
    samples: count,
    warmup,
    p50: percentile(times, 50),
    p95: percentile(times, 95),
    p99: percentile(times, 99),
    p999: percentile(times, 99.9),
    max: times[times.length - 1]!,
    throughput: count / (elapsed / 1000),
  };
}
