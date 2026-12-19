import { issueDecision, randomBytes } from "@gatepass/receipt";

const tool = process.argv[2];
const args = JSON.parse(process.argv[3] ?? "{}");
const id = process.argv[4] ?? "rec-python-1";
const key = Buffer.from(process.env.GATEPASS_ADAPTER_KEY ?? "", "hex");
const privateKey = key.length === 32 ? key : randomBytes(32);
const receipt = issueDecision({
  id,
  receiptId: `rcpt-${id}`,
  action: { firmId: "sample-bd", agentId: "agent-desk", permitId: "permit-wire", tool, args },
  caseRef: "WIRE-4401",
  approverId: "approver-ops",
  approverLabel: "J. Rivera",
  decision: "approve",
  at: "2026-12-11T16:20:00.000Z",
  privateKey,
  namespaceId: "gatepass",
  profileId: "mcp-approval",
  playbookId: "mcp-exact",
  playbookVersion: "2026-12-11",
  policyId: "mcp-exact",
  policyVersion: "2026-12-11",
  presence: "ed25519_local",
});
process.stdout.write(JSON.stringify({ receipt, key: Buffer.from(privateKey).toString("hex") }));
