# Decision Record comment

A local action. It reads one Decision Record, prints Valid, Tampered, Revoked, or Rejected, and includes a `#gp=` link for the verify page. The default origin is `http://127.0.0.1:4173`. That is a placeholder. It is not a public host.

Marketplace listing is not done. No secret is required to print the comment.

## On a laptop

From the repo root, after `npm install` and a sample record:

```bash
npm run gatepass -- sample --out /tmp/gatepass-decision.json
node --import tsx .github/actions/decision-record/comment.ts /tmp/gatepass-decision.json
```

The process prints the comment and `Not posted. posting is off`. It exits 0 when the word is Valid.

Stdin works with `-`:

```bash
node --import tsx .github/actions/decision-record/comment.ts - < /tmp/gatepass-decision.json
```

## In a workflow

```yaml
- uses: actions/checkout@v4
- uses: actions/setup-node@v4
  with:
    node-version: 20
- run: npm install
- uses: ./.github/actions/decision-record
  with:
    record: record.json
```

Posting a pull-request comment needs `GATEPASS_POST_COMMENT=1`, `GITHUB_TOKEN`, `GITHUB_REPOSITORY`, and `GATEPASS_PR_NUMBER`. Without those, the action still prints the body and does not call GitHub.

The spec linked from the comment is `docs/SPEC.md`. It is experimental v0.1, not an IETF standard, and not a certification.
