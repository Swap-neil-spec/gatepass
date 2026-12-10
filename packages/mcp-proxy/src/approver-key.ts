import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { publicKeyHex } from "@gatepass/kit";

export interface LocalApprover {
  id: "local_key";
  label: "Local key";
  privateKey: Uint8Array;
  publicKey: string;
  file: string;
  directory: string;
}

export function approverDirectory(override?: string): string {
  return override && override.length > 0 ? override : join(homedir(), ".gatepass");
}

export function loadApproverKey(directory: string): LocalApprover {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  chmodSync(directory, 0o700);
  const file = join(directory, "approver.key");
  let seed: Uint8Array;
  if (!existsSync(file)) {
    seed = new Uint8Array(randomBytes(32));
    writeFileSync(file, seed, { mode: 0o600 });
  } else {
    seed = new Uint8Array(readFileSync(file));
  }
  chmodSync(file, 0o600);
  const mode = statSync(file).mode & 0o777;
  if (mode !== 0o600) {
    throw new Error(`The approval key at ${file} is not private. The tool was not run.`);
  }
  if (seed.length !== 32) {
    throw new Error(`The approval key at ${file} could not be read. The tool was not run.`);
  }
  return {
    id: "local_key",
    label: "Local key",
    privateKey: seed,
    publicKey: publicKeyHex(seed),
    file,
    directory,
  };
}
