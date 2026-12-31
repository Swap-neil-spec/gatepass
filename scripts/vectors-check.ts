import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { actionHash, argsHash, jcs, parseJsonStrict } from "@gatepass/receipt";

const vectors = JSON.parse(readFileSync(new URL("../spec/vectors/canonical.json", import.meta.url), "utf8")) as {
  cases: Array<{
    id: string;
    value?: unknown;
    jcs?: string;
    args?: Record<string, unknown>;
    firmId?: string;
    agentId?: string;
    permitId?: string;
    tool?: string;
  }>;
  reject: Array<{ id: string; json?: string; value?: unknown }>;
};

let failed = 0;
function fail(message: string): void {
  failed += 1;
  process.stderr.write(`${message}\n`);
}

const tsOut: Record<string, { jcs?: string; argsHash?: string; actionHash?: string; error?: string }> = {};

for (const item of vectors.cases) {
  try {
    if (item.args && item.firmId && item.agentId && item.permitId && item.tool) {
      const canonical = jcs(item.args);
      const args = argsHash(item.args);
      const action = actionHash({
        firmId: item.firmId,
        agentId: item.agentId,
        permitId: item.permitId,
        tool: item.tool,
        args: item.args,
      });
      tsOut[item.id] = { jcs: canonical, argsHash: args, actionHash: action };
      if (item.jcs && item.jcs !== canonical) fail(`${item.id}: JCS bytes drifted from the vector`);
    } else if (item.value !== undefined) {
      const canonical = jcs(item.value);
      tsOut[item.id] = { jcs: canonical };
      if (item.jcs && item.jcs !== canonical) fail(`${item.id}: expected ${item.jcs} got ${canonical}`);
    }
  } catch (error) {
    fail(`${item.id}: TypeScript rejected a valid vector (${error instanceof Error ? error.message : "error"})`);
  }
}

for (const item of vectors.reject) {
  try {
    const value = item.json ? parseJsonStrict(item.json) : item.value;
    if (!item.json || item.id === "lone-surrogate") jcs(value);
    fail(`${item.id}: TypeScript accepted a reject vector`);
    tsOut[item.id] = { error: "accepted" };
  } catch (error) {
    tsOut[item.id] = { error: error instanceof Error ? error.message : "rejected" };
  }
}

const py = spawnSync(
  "python3",
  ["-c", `
import json, os, sys
sys.path.insert(0, os.environ["GATEPASS_PY"])
from gatepass.jcs import jcs, args_hash, action_hash
from gatepass.parse import parse_json_strict
vectors = json.load(open(os.environ["GATEPASS_VECTORS"], encoding="utf-8"))
out = {}
for item in vectors["cases"]:
    try:
        if item.get("args") and item.get("firmId"):
            out[item["id"]] = {
                "jcs": jcs(item["args"]),
                "argsHash": args_hash(item["args"]),
                "actionHash": action_hash(firm_id=item["firmId"], agent_id=item["agentId"], permit_id=item["permitId"], tool=item["tool"], args=item["args"]),
            }
        else:
            out[item["id"]] = {"jcs": jcs(item["value"])}
    except Exception as error:
        out[item["id"]] = {"error": str(error)}
for item in vectors["reject"]:
    try:
        if item.get("json"):
            value = parse_json_strict(item["json"])
            if item["id"] == "lone-surrogate":
                jcs(value)
        else:
            jcs(item["value"])
        out[item["id"]] = {"error": "accepted"}
    except Exception as error:
        out[item["id"]] = {"error": str(error)}
print(json.dumps(out, ensure_ascii=False))
`],
  {
    encoding: "utf8",
    env: {
      ...process.env,
      GATEPASS_PY: new URL("../open/python/gatepass/src", import.meta.url).pathname,
      GATEPASS_VECTORS: new URL("../spec/vectors/canonical.json", import.meta.url).pathname,
    },
  },
);

if (py.status !== 0) {
  process.stderr.write(py.stderr || "python vectors failed\n");
  process.exit(1);
}

const pyOut = JSON.parse(py.stdout) as typeof tsOut;
for (const id of Object.keys(tsOut)) {
  const left = tsOut[id];
  const right = pyOut[id];
  if (!right) {
    fail(`${id}: Python produced no result`);
    continue;
  }
  if (left?.jcs !== right.jcs || left?.argsHash !== right.argsHash || left?.actionHash !== right.actionHash) {
    fail(`${id}: TypeScript and Python bytes differ`);
    process.stderr.write(`  ts ${JSON.stringify(left)}\n  py ${JSON.stringify(right)}\n`);
  }
  if ((left?.error === "accepted") !== (right.error === "accepted")) {
    fail(`${id}: accept/reject mismatch`);
  }
}

if (failed > 0) {
  process.stderr.write(`vectors:check failed ${failed}\n`);
  process.exit(1);
}
process.stdout.write(`vectors:check ok ${Object.keys(tsOut).length} cases\n`);
