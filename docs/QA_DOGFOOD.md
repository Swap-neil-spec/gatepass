# Pre-user dogfood

29 October 2026. Run this before a demo. It is a checklist and two local commands. It is not a monitoring product, and it is not a certification.

## Commands

```bash
npm install
npm test
```

`npm test` includes the shadow user and the browser smoke. Either one failing stops the run.

Shadow user only:

```bash
node --import tsx scripts/dogfood/shadow-user.ts
```

Browser smoke only, with the three local pages up:

```bash
node scripts/dogfood/smoke.mjs
```

## Checklist

| Journey | Pass looks like |
| --- | --- |
| Signup submit | One primary button. A good address says you are on the list and points at a signed receipt. A bad address says nothing was saved. |
| Verify, good receipt | The first line is verified, arguments bound, not revoked. |
| Verify, bad receipt | Tamper or a broken signature says invalid and withholds the facts. |
| Tier approve | Inbox says how many challenges need a person. Approve shows would have sent and a decision record with id, policy version, and revoke status. |
| Tier revoke | Revoke drafter-02. The desk says the agent no longer has authority. |
| Playbook assign | The same playbook seats another synthetic agent. |
| Soft forget | The row leaves active recall. The signed decision record stays in the export. |
| Jump | Ctrl+K or Cmd+K opens the challenge list. Escape closes it. |

The shadow user covers approve, deny, verify, revoke, playbook assign, namespace isolation, and soft forget. The browser smoke takes the file the Tier desk signs on approve. `gatepass verify --args` must accept the draft the approver saw and reject a changed draft with `args_mismatch`. After revoke, `gatepass verify --require-active` on the new record must fail and say revoked. A failure prints `smoke fail` and the time before the process exits.
