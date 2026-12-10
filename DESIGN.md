# Design

GatePass should read like audit-grade infrastructure: calm, exact, and usable the first time someone opens it.

## Who it is for

Three groups use the same screens. The visual system is chosen for all three, not for a general marketing site.

Payments engineers ship software that moves customer money. They need the amount, the payee, and the account before any explanation, tabular figures so amounts do not shift, and one button that checks a sample record before they trust the tool.

Security and compliance leads (model risk, SOC 2, exam readiness) need a stable verdict order, words as well as color, and a report they can hand to someone else. Tampered is a separate color from Denied, because a changed record is not the same event as a person saying no. Waiting for your approval is amber, not red, because the action has not failed yet.

Tool developers wiring actions need a policy file they can copy, a one-line command that prints a verdict, and the raw JSON one click away. The command palette and the policy file stay behind a disclosure or a shortcut so the first screen stays quiet.

## Principles

1. One primary action per screen. Other actions stay secondary or inside a disclosure.
2. The verdict comes first. The order is tampered, widened beyond mandate, revoked, then valid. Held and denied sit beside that set: held means waiting for a person, denied means a person said no.
3. Words carry the meaning. Color and icons repeat it. A short glossary says the same thing in plain language.
4. One accent. Blue is for focus, links, and the selected tab. It is not used for verdicts.
5. Money uses tabular figures. Hashes, keys, and account numbers use monospace. Copy sits next to anything a person might quote.
6. Show the action before the explanation: who is paid, how much, which account, which tool, then how that differs from the policy.
7. Motion is short and never required. `prefers-reduced-motion: reduce` stops animation.
8. Sample data is labeled synthetic sample. Empty states tell the next step, including a one-click sample record.

## Themes

Color is OKLCH, with a light theme and a dark theme. Neutral cool gray surfaces, hairline borders, and no decorative gradients. `data-theme` on the root selects the theme. A script in the document head sets it from storage, or from the system preference, before the first paint. The storage key is `gates-theme`.

Semantic pairs:

- Approved and valid: green.
- Waiting for your approval (held): amber.
- Denied: red. A person refused the action.
- Tampered: plum. The bytes changed after signing.
- Widened beyond mandate: copper. The request asks for more than it was allowed.
- Revoked: slate. The permission was withdrawn.

Text on backgrounds, chips, and input borders is checked against WCAG 2.2 AA. The pairs live in `packages/ui/src/tokens.ts`.

## Type

Sans and mono are the system UI fonts. No font file is downloaded.

The scale is 12, 13, 14, 15, 17, 20, 28, 36, and 44.

## Space

4, 8, 12, 16, 20, 24, 32, 40, 56, 80.

## Radius

4, 6, 8, 12, 16, and a pill.

## Elevation

Cards use a hairline and a 1px shadow. The command palette uses a deeper shadow. Borders that define a control meet a 3:1 contrast against the surface.

## Motion

120ms, 180ms, and 280ms, with easing `cubic-bezier(0.2, 0, 0, 1)`. The reduced-motion query sets those durations to 0ms and stops repeating animation.

## First visit

The start screen has one button, Check the sample record. Under it, five paths:

- Payments and refunds
- Treasury and payouts
- Destructive infrastructure
- Customer data exports
- Code and repository writes

Each path has three steps, a policy file in the call-policy shape (`id`, `version`, `thresholds`, `budgets`, `multi`, `destructiveHold`), a picture of the held approval, and the line an evidence report would show. The policy files are checked by `checkCallPolicy` against those field rules. Advanced detail, including the raw policy JSON and the verdict glossary, stays collapsed.

The repository command is:

`node gatepass-verify/bin/gatepass-verify.js fixtures/haps/valid.json --now 2026-01-09T00:01:00Z`

## Pages

- Gates (`apps/gates`): start, timeline, permissions, and check. Ctrl K or Command K opens verify, paste, and open-record. Drop or paste a record to check it. Hashes: `#start`, `#timeline`, `#mandate/widened`, `#verifier`, `#use/payments`.
- Approval (`apps/gates/approval.html`): the amount and payee come first. Approve is the primary control. On a narrow screen it is full width, so the decision is one tap. D denies. A approves.
- Evidence (`apps/gates/evidence.html`): decision records in verdict order, labeled as a synthetic sample.

The stylesheet is `packages/ui/src/ui.css`.

## Checker command

Node 20 or newer. Package `gatepass-verify`, version 0.1.0.

```bash
npx gatepass-verify --sample
npx gatepass-verify verify record.json --args args.json
```

`--sample` prints a sample Decision Record. Add `--out record.json` to write a file. `verify` checks that file. `--args args.json` checks the original tool arguments. `--require-active` exits non-zero when the record is revoked.

The package is private and is not on npm yet, so this command does not resolve from the registry until it is published.
