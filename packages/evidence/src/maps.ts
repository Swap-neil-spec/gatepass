export const FINRA_COLUMNS = {
  kind: "gatepass.column-map",
  regime: "FINRA books-and-records",
  sample: true,
  note: "These rows say which field a reviewer would look at. They are not a certification, not a 17a-4 opinion, not a FINRA 3110 program, and not a FINRA 3260 program. The customer firm, if it is a broker-dealer or an RIA, stays the regulated entity.",
  rule3260:
    "FINRA Rule 3260(b) requires prior written authorization and written acceptance of the account before discretion. Rule 3260(c) requires prompt written approval of each discretionary order. Rule 3260(d)(1) excepts only time and price for an order the customer already gave. An agent that chooses the security, the amount, or whether to act is outside that exception. This map does not claim the rule is met. The customer's prior written authorization, the member's written acceptance, and the time-and-price exception are not fields on the Decision Record.",
  rows: [
    { question: "What exactly was approved?", fields: ["argsHash", "actionHash"], limit: "The words of the draft are not stored. The hash is." },
    { question: "Who supervised it?", fields: ["approverId", "approverLabel"], limit: "Present only when a person decided. Standing policy has no person. The requester is agentId. The same id in both fields does not verify." },
    { question: "Which model, and which prompt?", fields: ["modelVersion", "promptHash", "outputHash"], limit: "Designed to support recordkeeping. Null means not recorded. This is not a 17a-4 program." },
    { question: "Which procedure was in force?", fields: ["policyVersion", "playbookVersion"], limit: "The date in the JSON file. Not a filing." },
    { question: "Can the file be silently replaced?", fields: ["prevHash", "signature"], limit: "The chain breaks if a middle record changes. This repo does not provide WORM storage." },
    { question: "Was authority withdrawn?", fields: ["revokeStatus"], limit: "A later link says revoked. The earlier signature remains." },
    { question: "How long is it kept?", fields: ["activity.json"], limit: "Retention is the firm's. This bundle is a file in the directory you chose." },
    {
      question: "Was this discretionary action authorized in writing before the agent chose the security, the amount, or whether to act?",
      fields: ["approverId", "approverLabel", "argsHash", "actionHash", "at"],
      limit: "Designed to support recordkeeping. A person is named only when the approver fields are set. The hashes bind the exact arguments. at is the record time. This is not a FINRA 3260 program.",
    },
  ],
} as const;

export const REGULATOR_COLUMNS = {
  kind: "gatepass.column-map",
  regime: "generic",
  sample: true,
  note: "A generic map of the five questions in this bundle. It is not a filing, not a supervisory procedure, and not legal advice.",
  rows: [
    { question: "Who owns the agent?", file: "owner.json", fields: ["firmId", "firmLabel", "approverIds", "approverLabel"] },
    { question: "What is the agent allowed to do?", file: "scope.json", fields: ["playbook", "permit"] },
    { question: "Which agent is this?", file: "agent.json", fields: ["agentId", "permitId", "namespaceId", "publicKey"] },
    { question: "How is the agent stopped?", file: "revocations.json", fields: ["revocations", "revokedDecisions"] },
    { question: "What did the agent do?", file: "activity.json", fields: ["decisions", "outcomes", "receipts"] },
  ],
} as const;
