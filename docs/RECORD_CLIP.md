# Record the 30 second clip

The clip is a terminal session. A swapped amount is refused, then `gatepass-verify` prints `Tampered`. Put the finished image at `docs/assets/tamper-clip.gif` so the README has a place to point.

## Run it

From the repo root, after `npm install`:

```bash
node --import tsx scripts/sample-tamper.ts
```

The command prints four beats:

1. A refund of 12.50 USD waits.
2. After approval, the same order with 99.00 USD is refused.
3. The original 12.50 USD call is forwarded.
4. The verifier checks that record against the swapped arguments and prints `Tampered`.

Nothing is sent. The signer is the public sample key.

## Capture

Use a large terminal font on a plain background. Start recording, run the command, and stop when `Tampered` has been on screen long enough to read. About 30 seconds is enough. Keep the whole command and the `Tampered` line in the frame.

Any local recorder is fine. On macOS the screenshot toolbar can record a window. `asciinema` can record the same session if you already use it. Export a short GIF or a silent clip. Do not add a voiceover that claims a customer, a download count, or a result this repo has not measured.

Check the words in the frame. The output says Sample, not a live firm. It does not ask anyone to install a published package.
