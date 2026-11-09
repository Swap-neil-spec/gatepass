const MAX_FRAME = 64 * 1024;

export function encodeFrame(message: unknown): string {
  return `${JSON.stringify(message)}\n`;
}

export function takeFrame(buffer: Buffer): { message: unknown; rest: Buffer } | null {
  const headerEnd = buffer.indexOf("\r\n\r\n");
  if (headerEnd === -1) {
    const newline = buffer.indexOf("\n");
    if (newline === -1) return null;
    if (newline > MAX_FRAME) throw new Error("That frame is too large. The tool was not run.");
    const line = buffer.subarray(0, newline).toString("utf8").trim();
    if (!line) return { message: null, rest: Buffer.from(buffer.subarray(newline + 1)) };
    return { message: JSON.parse(line) as unknown, rest: Buffer.from(buffer.subarray(newline + 1)) };
  }
  const match = /Content-Length:\s*(\d+)/i.exec(buffer.subarray(0, headerEnd).toString("utf8"));
  if (!match) return null;
  const length = Number(match[1]);
  if (!Number.isInteger(length) || length < 0 || length > MAX_FRAME) {
    throw new Error("That frame is too large. The tool was not run.");
  }
  const start = headerEnd + 4;
  if (buffer.length < start + length) return null;
  const body = buffer.subarray(start, start + length).toString("utf8");
  return { message: JSON.parse(body) as unknown, rest: Buffer.from(buffer.subarray(start + length)) };
}
