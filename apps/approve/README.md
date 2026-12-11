# Approve

Approve an example request on this computer, or on the website at `https://usegatepass.com/approve/`.

The requests are examples. They are not customer records. Nothing is sent.

## On this computer

Node 22.23.5. From the repo folder:

```bash
npm install
npm run approve
```

Open `http://localhost:4177`. Use localhost. An IP address cannot be the relying party.

1. Read the three steps. They explain the request and why $250.00 is not the same as $250.01.
2. Open the wire for $250.00 to Synthetic Vendor.
3. Choose Approve this request. This computer asks for a passkey. The page then says Approved, and the checker says Valid.

Deny this request leaves the money where it is.

## On the website

`https://usegatepass.com/approve/`

The passkey relying party is `usegatepass.com`. A preview hostname cannot complete that step.

Deploy and rollback are in [docs/DEPLOY.md](../../docs/DEPLOY.md).
