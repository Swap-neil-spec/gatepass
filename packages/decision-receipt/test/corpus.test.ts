import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { fromB64 } from "../src/ed25519.js";
import { verifyDecision, verifyOutcome, type Binding, type TrustPolicy } from "../src/verify.js";

const ARCHIVE = new URL("../fixtures/draft-gruszka-audit-decision-receipts-13-test-vectors.tar.gz", import.meta.url);
const ARCHIVE_SHA = "bafec66f7d357a8d317e2bea30795598fade438c6b88a839c002a7aac200a8df";

test("published draft-14 vectors for sections 3.2 to 3.4 pass", () => {
  const bytes = readFileSync(ARCHIVE);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), ARCHIVE_SHA);
  const dir = mkdtempSync(join(tmpdir(), "gatepass-draft14-"));
  execFileSync("tar", ["-xzf", ARCHIVE.pathname, "-C", dir]);
  const root = join(dir, "draft-gruszka-audit-decision-receipts-13-test-vectors");
  const policy = JSON.parse(readFileSync(join(root, "vectors/trust-policy.json"), "utf8")) as TrustPolicy;
  let passed = 0;
  let skipped = 0;
  const failures: string[] = [];
  for (const file of ["expected.json", "cose/expected-cose.json", "added-13/expected-13.json"]) {
    const data = JSON.parse(readFileSync(join(root, file), "utf8")) as {
      vectors: Array<{ name: string; expected: string; verifier?: { argv: string[] } }>;
    };
    for (const item of data.vectors) {
      const argv = item.verifier?.argv;
      if (!argv || argv.some((arg) => ["-held", "-approver-pub", "-passkey-pub", "-evaluation", "-check-evaluation", "-first", "-second", "-consumed", "-received"].includes(arg))) {
        skipped += 1;
        continue;
      }
      const result = run(root, policy, argv);
      const want = item.expected === "pass" ? "pass" : "fail";
      if (result !== want) failures.push(`${item.name} expected ${want} got ${result}`);
      else passed += 1;
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 12).join("\n"));
  assert.equal(passed, 199);
  assert.equal(skipped, 62);
});

function run(root: string, fallback: TrustPolicy, argv: string[]): "pass" | "fail" | "throw" {
  const read = (path: string) => new Uint8Array(readFileSync(join(root, path)));
  const flag = (name: string) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const binding = (name: string): Binding => (flag(name) === "cose" ? "cose" : "dsse");
  const file = argv.at(-1);
  if (!file) return "throw";
  const pub = flag("-pub") ?? "";
  const policyPath = flag("-policy");
  const policy = policyPath ? (JSON.parse(readFileSync(join(root, policyPath), "utf8")) as TrustPolicy) : fallback;
  try {
    if (argv[0] === "decision") {
      const kase = flag("-case");
      const result = verifyDecision({
        bytes: read(file),
        binding: binding("-binding"),
        publicKey: fromB64(pub),
        publicKeyB64: pub,
        policy,
        signer: flag("-signer") ?? "",
        t: flag("-t") ?? "",
        audience: flag("-aud"),
        nonce: flag("-nonce"),
        kase: kase === "approval" || kase === "declined" || kase === "executed" ? kase : "",
        action: flag("-action") ? read(flag("-action") as string) : undefined,
        approval: flag("-approval") ? read(flag("-approval") as string) : undefined,
      });
      return result.ok ? "pass" : "fail";
    }
    if (argv[0] === "outcome") {
      const decision = flag("-decision");
      const decisionPub = flag("-decision-pub") ?? "";
      if (!decision) return "throw";
      const result = verifyOutcome({
        bytes: read(file),
        binding: binding("-binding"),
        publicKey: fromB64(pub),
        publicKeyB64: pub,
        policy,
        executorId: flag("-executor-id") ?? "",
        effect: flag("-effect") ? read(flag("-effect") as string) : undefined,
        decisionBytes: read(decision),
        decisionBinding: binding("-decision-binding"),
        decisionPublicKey: fromB64(decisionPub),
        decisionPublicKeyB64: decisionPub,
        decisionSigner: flag("-decision-signer") ?? "",
        t: flag("-t") ?? "",
        decisionAudience: flag("-decision-aud"),
        decisionNonce: flag("-decision-nonce"),
      });
      return result.ok ? "pass" : "fail";
    }
    return "throw";
  } catch {
    return "throw";
  }
}
