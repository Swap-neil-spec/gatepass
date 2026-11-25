import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { OutsideSigner } from "@gatepass/kit";

const SCRIPT = fileURLToPath(new URL("./witness-sign.mjs", import.meta.url));

/** Signs with a key file from a child process. This process does not read the seed. */
export function spawnOutsideSigner(keyFile: string): OutsideSigner {
  const listed = spawnSync(process.execPath, [SCRIPT, "pubkey", keyFile], { encoding: "utf8" });
  if (listed.status !== 0 || !/^[0-9a-f]{64}$/.test(listed.stdout)) {
    throw new Error(listed.stderr.trim() || "The witness signer did not start.");
  }
  const publicKey = listed.stdout.trim();
  return {
    publicKey,
    sign(payload: string): string {
      const signed = spawnSync(process.execPath, [SCRIPT, "sign", keyFile], { input: payload, encoding: "utf8" });
      if (signed.status !== 0 || !/^[0-9a-f]{128}$/.test(signed.stdout.trim())) {
        throw new Error(signed.stderr.trim() || "The witness signer refused this record.");
      }
      return signed.stdout.trim();
    },
  };
}
