# Approve a sample request

This is a local page for one sample desk. It is not hosted, and it is not a bank connection. The requests are synthetic. Nothing is sent.

You need Node 20 or newer. In this repo folder:

```bash
npm install
npm run demo
```

The terminal names the sample request and prints the address. Open:

`http://localhost:4177`

Use localhost. An IP address cannot use the passkey on this page.

## What you do

1. Read the three steps. They explain the request and why $250.00 is not the same as $250.01.
2. Open the wire for $250.00 to Synthetic Vendor.
3. Choose Approve this request. The computer asks for a passkey. The page then says Approved, and the checker says Valid.

Deny this request leaves the money where it is. The checker can still say Valid, because the denial record itself was signed.

![The three step introduction](docs/guide.png)

![The waiting requests](docs/queue.png)

![The wire, with the exact amount](docs/detail.png)

![Approved, and the checker result](docs/receipt.png)

## If something looks wrong

- The terminal must keep running. Press Ctrl+C when you are done.
- If the page says Offline, the checker on this phone still runs after the first visit.
- A link that is not one of the three sample requests shows an error and does not approve anything.
- Push is off. A link such as `#approval=wire-4401` opens that one request.

This is sample data for a synthetic desk. It is not a customer, and it is not a certification.
