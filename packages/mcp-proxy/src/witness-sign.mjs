import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

const [command, keyFile] = process.argv.slice(2);
const seed = readFileSync(keyFile);
if (seed.length !== 32) {
  process.stderr.write("The witness key could not be read.\n");
  process.exit(1);
}
const pkcs8 = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]);
const privateKey = createPrivateKey({ key: pkcs8, format: "der", type: "pkcs8" });
const spki = createPublicKey(privateKey).export({ format: "der", type: "spki" });
const raw = Buffer.isBuffer(spki) ? spki.subarray(spki.length - 32) : Buffer.from(spki).subarray(-32);
if (command === "pubkey") {
  process.stdout.write(raw.toString("hex"));
  process.exit(0);
}
if (command !== "sign") {
  process.stderr.write("Usage: witness-sign.mjs pubkey|sign <keyfile>\n");
  process.exit(2);
}
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const payload = Buffer.concat(chunks);
process.stdout.write(sign(null, payload, privateKey).toString("hex"));
