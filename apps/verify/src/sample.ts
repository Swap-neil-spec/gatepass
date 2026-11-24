import tierPolicy from "../../../packages/kit/policy/tier.json";
import {
  buildSampleChain,
  demoPrivateKey,
  issueDecisionRecord,
  revokeDecisionRecord,
  type DecisionRecordDoc,
  type SampleChain,
} from "@gatepass/kit";
import { shareUrl } from "./share.js";

export const VERIFY_ORIGIN = "https://verify.usegatepass.com";

let chainCache: SampleChain | null = null;
let decisionCache: DecisionRecordDoc | null = null;

export function sharedSampleChain(): SampleChain {
  chainCache ??= buildSampleChain(tierPolicy);
  return chainCache;
}

export function sharedSampleDecision(): DecisionRecordDoc {
  if (decisionCache) return decisionCache;
  const sample = sharedSampleChain();
  const receipt = sample.chain.find((item) => item.id === sample.focusId) ?? sample.chain[0];
  if (!receipt) throw new Error("sample chain is empty");
  decisionCache = issueDecisionRecord({
    id: "dr_sample_acat",
    receipt,
    namespaceId: "ns_sample_desk",
    profileId: "gp_ns_sample_desk",
    playbookId: "pb_sample_desk_ops",
    playbookVersion: "2026-10-29",
    policyId: tierPolicy.id,
    policyVersion: tierPolicy.version,
    prevHash: null,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  return decisionCache;
}

export function sampleDecisionJson(): string {
  return JSON.stringify(sharedSampleDecision());
}

export function goldenVerifyUrl(origin = VERIFY_ORIGIN): string {
  const url = shareUrl(origin, "/", sampleDecisionJson());
  if (!url.includes("#gp=")) throw new Error("sample decision did not fit a share link");
  return url;
}

let revokedCache: DecisionRecordDoc | null = null;

export function sharedRevokedDecision(): DecisionRecordDoc {
  if (revokedCache) return revokedCache;
  revokedCache = revokeDecisionRecord({
    id: "dr_sample_acat_revoke",
    prior: sharedSampleDecision(),
    at: "2026-10-29T20:15:00.000Z",
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  return revokedCache;
}

export function sharedTamperedDecision(): DecisionRecordDoc {
  const doc = sharedSampleDecision();
  const last = doc.signature.slice(-1);
  return { ...doc, signature: `${doc.signature.slice(0, -1)}${last === "a" ? "b" : "a"}` };
}
