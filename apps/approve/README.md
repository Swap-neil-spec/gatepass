# Approver

A local mobile approver. It is a Vite app in this repo. It is not hosted and it is not published.

Open it on localhost so the passkey ceremony can run:

```bash
npm run approve
```

That serves `http://localhost:4177`. An IP address cannot be the relying party.

The queue is synthetic. Approve and deny both ask for a platform passkey with user verification. The WebAuthn challenge is the action hash followed by a 16 byte nonce. The checker result is Valid, Tampered, Revoked, or Rejected, and the service worker keeps that checker on the phone after the first visit.

Push is off. A link shaped as `#approval=wire-4401` is the email entry.
