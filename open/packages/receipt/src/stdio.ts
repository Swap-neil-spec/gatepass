import { PassThrough } from "node:stream";
import { parseJsonStrict } from "./parse.js";

/**
 * Copy newline-delimited JSON from stdin onto a stream after duplicate-key rejection.
 * A refused line is not forwarded.
 */
export function strictStdinStream(stdin: NodeJS.ReadableStream = process.stdin, stderr: NodeJS.WritableStream = process.stderr): PassThrough {
  const input = new PassThrough();
  let buffer = "";
  stdin.setEncoding?.("utf8");
  stdin.on("data", (chunk: string | Buffer) => {
    buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    for (;;) {
      const nl = buffer.indexOf("\n");
      if (nl === -1) break;
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      const trimmed = line.trim();
      if (!trimmed) {
        input.write("\n");
        continue;
      }
      try {
        parseJsonStrict(trimmed);
        input.write(`${line}\n`);
      } catch (error) {
        const duplicate = error instanceof Error && error.message === "duplicate_key";
        stderr.write(duplicate ? "Duplicate JSON keys are refused. The call was not accepted.\n" : "The frame was not JSON. The call was not accepted.\n");
        const id = readId(trimmed);
        process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32700, message: duplicate ? "duplicate_key" : "json" } })}\n`);
      }
    }
  });
  stdin.on("end", () => input.end());
  stdin.on("close", () => {
    if (!input.writableEnded) input.end();
  });
  return input;
}

function readId(line: string): unknown {
  const match = /"id"\s*:\s*("(?:\\.|[^"\\])*"|-?\d+|null)/.exec(line);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]) as unknown;
  } catch {
    return null;
  }
}
