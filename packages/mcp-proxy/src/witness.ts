import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { verifyCheckpoint, type SignedCheckpoint, type WitnessProof } from "@gatepass/kit";

export interface WitnessResponse {
  status: number;
  body?: Record<string, unknown>;
  bytes?: Uint8Array;
}

export type WitnessFetch = (url: string, init: { method: "POST"; headers: Record<string, string>; body: Buffer }) => WitnessResponse;

export interface Witness {
  readonly id: WitnessProof["witness"];
  publish(checkpoint: SignedCheckpoint): WitnessProof;
  latest(): WitnessProof | null;
}

export function fileWitness(directory: string): Witness {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const latestFile = join(directory, "checkpoint.json");
  const logFile = join(directory, "checkpoints.jsonl");
  return {
    id: "file",
    publish(checkpoint) {
      const proof = fileProof(checkpoint);
      writeFileSync(latestFile, `${JSON.stringify(checkpoint, null, 2)}\n`, { mode: 0o600 });
      chmodSync(latestFile, 0o600);
      appendFileSync(logFile, `${JSON.stringify(proof)}\n`, { mode: 0o600 });
      chmodSync(logFile, 0o600);
      return proof;
    },
    latest() {
      try {
        const checkpoint = JSON.parse(readFileSync(latestFile, "utf8")) as unknown;
        const checked = verifyCheckpoint(checkpoint);
        return checked.ok ? fileProof(checked.checkpoint) : null;
      } catch {
        return null;
      }
    },
  };
}

export function gitWitness(directory: string): Witness {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, "checkpoint.json");
  git(directory, ["init", "-q"]);
  return {
    id: "git",
    publish(checkpoint) {
      writeFileSync(file, `${JSON.stringify(checkpoint)}\n`, { mode: 0o600 });
      git(directory, ["add", "checkpoint.json"]);
      git(directory, ["commit", "-q", "--allow-empty", "-m", `checkpoint ${checkpoint.payloadHash}`]);
      const commit = git(directory, ["rev-parse", "HEAD"]).trim();
      const proof: WitnessProof = {
        v: 1,
        kind: "gatepass.witness",
        witness: "git",
        checkpointHash: checkpoint.payloadHash,
        body: { commit, head: checkpoint.payloadHash },
      };
      writeFileSync(join(directory, "witness.json"), `${JSON.stringify(proof)}\n`, { mode: 0o600 });
      return proof;
    },
    latest() {
      try {
        return JSON.parse(readFileSync(join(directory, "witness.json"), "utf8")) as WitnessProof;
      } catch {
        return null;
      }
    },
  };
}

export function rekorWitness(options: { url?: string; fetch?: WitnessFetch } = {}): Witness {
  const url = options.url ?? "https://rekor.sigstore.dev";
  const request = options.fetch ?? curlFetch;
  let stored: WitnessProof | null = null;
  return {
    id: "rekor",
    publish(checkpoint) {
      const hash = checkpoint.payloadHash.slice("sha256:".length);
      const response = request(`${url.replace(/\/$/, "")}/api/v1/log/entries`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: Buffer.from(JSON.stringify({
          apiVersion: "0.0.1",
          kind: "hashedrekord",
          spec: { data: { hash: { algorithm: "sha256", value: hash } } },
        })),
      });
      if (response.status < 200 || response.status >= 300) throw new Error("The Rekor witness did not accept the chain head.");
      const uuid = typeof response.body?.uuid === "string" ? response.body.uuid : "";
      if (uuid.length < 8) throw new Error("The Rekor witness did not accept the chain head.");
      stored = {
        v: 1,
        kind: "gatepass.witness",
        witness: "rekor",
        checkpointHash: checkpoint.payloadHash,
        body: { uuid, hash },
      };
      return stored;
    },
    latest() {
      return stored;
    },
  };
}

export function rfc3161Witness(options: { url?: string; fetch?: WitnessFetch } = {}): Witness {
  const url = options.url ?? "https://freetsa.org/tsr";
  const request = options.fetch ?? curlFetch;
  let stored: WitnessProof | null = null;
  return {
    id: "rfc3161",
    publish(checkpoint) {
      const hash = Buffer.from(checkpoint.payloadHash.slice("sha256:".length), "hex");
      const response = request(url, {
        method: "POST",
        headers: { "content-type": "application/timestamp-query" },
        body: timeStampReq(hash),
      });
      const bytes = response.bytes ? Buffer.from(response.bytes) : Buffer.alloc(0);
      if (response.status < 200 || response.status >= 300 || bytes.length === 0) {
        throw new Error("The timestamp witness did not accept the chain head.");
      }
      if (!bytes.includes(hash)) throw new Error("The timestamp witness did not bind this chain head.");
      stored = {
        v: 1,
        kind: "gatepass.witness",
        witness: "rfc3161",
        checkpointHash: checkpoint.payloadHash,
        body: { token: bytes.toString("base64") },
      };
      return stored;
    },
    latest() {
      return stored;
    },
  };
}

function fileProof(checkpoint: SignedCheckpoint): WitnessProof {
  return {
    v: 1,
    kind: "gatepass.witness",
    witness: "file",
    checkpointHash: checkpoint.payloadHash,
    body: { checkpoint },
  };
}

function git(directory: string, args: string[]): string {
  const result = spawnSync("git", ["-C", directory, "-c", "user.name=GatePass witness", "-c", "user.email=witness@localhost", "-c", "commit.gpgsign=false", ...args], {
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(result.stderr.trim() || "The git witness could not store the chain head.");
  return result.stdout;
}

function curlFetch(url: string, init: { method: "POST"; headers: Record<string, string>; body: Buffer }): WitnessResponse {
  const headerArgs = Object.entries(init.headers).flatMap(([key, value]) => ["-H", `${key}: ${value}`]);
  const result = spawnSync("curl", ["-sS", "-X", init.method, ...headerArgs, "--data-binary", "@-", "-w", "\n%{http_code}", url], {
    input: init.body,
  });
  if (result.status !== 0) throw new Error("The witness could not be reached.");
  const raw = result.stdout;
  const split = raw.lastIndexOf(0x0a);
  const status = Number(raw.subarray(split + 1).toString("utf8"));
  const bytes = raw.subarray(0, Math.max(split, 0));
  let body: Record<string, unknown> | undefined;
  try {
    const parsed = JSON.parse(bytes.toString("utf8")) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  } catch {
    body = undefined;
  }
  return { status: Number.isFinite(status) ? status : 0, body, bytes };
}

/** SHA-256 TimeStampReq, RFC 3161, with certReq false. */
export function timeStampReq(hash: Buffer): Buffer {
  const oid = Buffer.from("0609608648016503040201", "hex");
  const algorithm = derSequence(Buffer.concat([oid, Buffer.from("0500", "hex")]));
  const imprint = derSequence(Buffer.concat([algorithm, derOctet(hash)]));
  const body = Buffer.concat([derInteger(Buffer.from([1])), imprint, Buffer.from("010100", "hex")]);
  return derSequence(body);
}

function derSequence(body: Buffer): Buffer {
  return Buffer.concat([Buffer.from([0x30]), derLength(body.length), body]);
}

function derOctet(body: Buffer): Buffer {
  return Buffer.concat([Buffer.from([0x04]), derLength(body.length), body]);
}

function derInteger(body: Buffer): Buffer {
  return Buffer.concat([Buffer.from([0x02]), derLength(body.length), body]);
}

function derLength(length: number): Buffer {
  if (length < 128) return Buffer.from([length]);
  return Buffer.concat([Buffer.from([0x81]), Buffer.from([length])]);
}
