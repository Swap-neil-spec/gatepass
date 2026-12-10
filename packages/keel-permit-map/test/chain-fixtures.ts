import { createRequire } from "node:module";
import { bindChild, mandatePermit, withAuthority, type PermitShape } from "../src/map.js";

const require = createRequire(import.meta.url);
const playbook = require("@gatepass/kit/policy/playbook-tier.json") as { id: string };

const BINDING = "a32d9518cbe8f32aa666132f3098e24729c11cb11193b91ffbe96d45c76698d9";

export interface DraftView {
  max_depth?: number;
  constraints?: Record<string, unknown>[];
  denied_actions?: { operation: string; resource: string }[];
  time_window?: { start: string; end: string } | null;
  scope?: string[];
  expires_at?: number | string;
  floors?: Record<string, unknown>;
  max_chain_links?: number | string;
}

export type ViewedPermit = PermitShape & {
  decision_details: PermitShape["decision_details"] & { gatepass_local_draft_view?: DraftView };
};

export function buildDepthChain(): {
  root: ViewedPermit;
  sub: ViewedPermit;
  sub2: ViewedPermit;
  leaf: ViewedPermit;
} {
  const root0 = mandate();
  const root = retarget(root0, root0.id, null, { max_depth: 3 });
  const sub = retarget(
    withAuthority(root0, {
      tools: ["draft_status", "read_case", "send_status"],
      max_amount: 10000,
      destinations: ["clearing"],
    }),
    "pm_depth_sub",
    root,
    { max_depth: 2 },
  );
  const sub2 = retarget(
    withAuthority(sub, { tools: ["draft_status", "read_case"], max_amount: 5000, destinations: ["clearing"] }),
    "pm_depth_sub2",
    sub,
    { max_depth: 1 },
  );
  const leaf = asChild(
    retarget(
      withAuthority(sub2, {
        tools: ["draft_status"],
        max_amount: 100,
        destinations: [],
        use: "once",
        binding_request_hash: BINDING,
      }),
      "dr_depth_leaf",
      sub2,
      { max_depth: 0 },
    ),
  );
  return { root, sub, sub2, leaf };
}

export function buildChainFixtures(): Record<string, ViewedPermit> {
  const root = mandate();
  const equalParent = retarget(root, root.id, null, { max_depth: 1 });
  const equalChild = retarget(root, "pm_equal_scope", equalParent, { max_depth: 0 });
  const amountChild = retarget(withAuthority(root, { max_amount: 10000 }), "pm_amount_narrower", equalParent, { max_depth: 0 });
  const sameCap = asChild(
    retarget(
      withAuthority(root, { tools: ["draft_status"], use: "once", binding_request_hash: BINDING }),
      "dr_same_cap",
      root,
    ),
  );
  const denialParent = retarget(root, root.id, null, {
    max_depth: 1,
    denied_actions: [{ operation: "use", resource: `${playbook.id}/refund_order` }],
  });
  const denialChild = asChild(
    retarget(
      withAuthority(root, { tools: ["draft_status"], use: "once", binding_request_hash: BINDING }),
      "dr_denial_dropped",
      denialParent,
      { max_depth: 0 },
    ),
  );
  const chainRoot = retarget(root, root.id, null, { max_depth: 2 });
  const subAuthority = withAuthority(root, {
    tools: ["draft_status", "read_case"],
    max_amount: 10000,
    destinations: ["clearing"],
  });
  const chainSub = retarget(subAuthority, "pm_sub_demo_bd", chainRoot, { max_depth: 1 });
  const chainLeaf = asChild(
    retarget(
      withAuthority(chainSub, {
        tools: ["draft_status"],
        max_amount: 100,
        destinations: [],
        use: "once",
        binding_request_hash: BINDING,
      }),
      "dr_chain_leaf",
      chainSub,
      { max_depth: 0 },
    ),
  );
  return {
    "equal-parent.json": equalParent,
    "child-equal-scope.json": equalChild,
    "child-amount-narrower.json": amountChild,
    "child-same-cap.json": sameCap,
    "denial-parent.json": denialParent,
    "denial-child.json": denialChild,
    "chain-root.json": chainRoot,
    "chain-root-revoked.json": revokedCopy(chainRoot),
    "chain-sub-active.json": chainSub,
    "chain-sub-revoked.json": revokedCopy(chainSub),
    "chain-leaf.json": chainLeaf,
  };
}

function mandate(): ViewedPermit {
  return mandatePermit({
    playbook,
    policyVersion: "2026-10-28",
    now: "2026-10-29T00:00:00.000Z",
    maxAmount: 25000,
    destinations: ["client_of_record", "clearing"],
  });
}

function retarget(permit: PermitShape, id: string, parent: PermitShape | null, draft?: DraftView): ViewedPermit {
  const linked = parent ? bindChild(permit, parent) : permit;
  const decision_details: ViewedPermit["decision_details"] = {
    ...linked.decision_details,
    gatepass_id: id,
    revoke_status: "active",
  };
  if (draft) decision_details.gatepass_local_draft_view = draft;
  return { ...linked, id, decision_details };
}

function revokedCopy(permit: ViewedPermit): ViewedPermit {
  return {
    ...permit,
    decision: "deny",
    reason: "gatepass-revoked",
    decision_details: { ...permit.decision_details, revoke_status: "revoked" },
  };
}

function asChild(permit: ViewedPermit): ViewedPermit {
  const tool = permit.decision_details.gatepass_authority_lineage.authority_representation.tools[0] ?? null;
  return {
    ...permit,
    reason: "gatepass-verified",
    subject_type: "gatepass.agent",
    subject_id: "drafter-02",
    action_name: tool,
    decision_details: { ...permit.decision_details, gatepass_kind: "gatepass.decision", result: "recorded" },
  };
}
