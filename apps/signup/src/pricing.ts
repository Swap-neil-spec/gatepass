/** Hypothesis figures for design-partner talks. Not a price list and not traction. */
export const EARLY_ACCESS = {
  kicker: "Hypothesis",
  title: "Early access prices are hypotheses.",
  lede: "These figures are for design-partner talks. They are not a price list. Nothing is for sale on this page.",
  tiers: [
    {
      name: "Free",
      price: "$0",
      detail: "Hypothesis: public verify, and the kit in a source checkout. Hosted signing is not included.",
    },
    {
      name: "Team",
      price: "~$99/mo",
      detail: "Hypothesis: about $99 per month for a namespace. Hosted signer, retention, and Slack approvals.",
    },
    {
      name: "Business",
      price: "~$1,000+/mo",
      detail: "Hypothesis: about $1,000 or more per month. SSO, audit export, and a revoke response target.",
    },
  ],
  partner: "Design-partner hypothesis: no charge for 90 days, then a founder price. This page does not sign anyone.",
  recordkeeping: "Hosted retention is designed to support recordkeeping. Not a certification.",
  placeholder: "Design partner requests go through the access form. We reply by email.",
} as const;
