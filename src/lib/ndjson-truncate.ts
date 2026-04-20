export const MAX_NDJSON_LINE_BYTES = 4096;

/** Byte-safe UTF-8 truncation. Does not split codepoints. */
export function truncateUtf8(input: string, maxBytes: number): string {
  const buf = Buffer.from(input, "utf8");
  if (buf.length <= maxBytes) return input;
  let end = maxBytes;
  while (end > 0) {
    const b = buf[end];
    if (b === undefined) break;
    if ((b & 0b1100_0000) === 0b1000_0000) {
      end -= 1;
    } else {
      break;
    }
  }
  return buf.subarray(0, end).toString("utf8");
}

/**
 * Truncate a JSON NDJSON line into valid JSON that fits in MAX_NDJSON_LINE_BYTES
 * including the trailing newline.
 */
export function truncateNdjsonLine(line: string): string {
  if (Buffer.byteLength(`${line}\n`, "utf8") <= MAX_NDJSON_LINE_BYTES) return line;
  const overhead = Buffer.byteLength('{"truncated":true,"preview":""}\n', "utf8");
  let maxPreviewBytes = Math.max(MAX_NDJSON_LINE_BYTES - overhead - 24, 8);
  while (maxPreviewBytes > 0) {
    const preview = truncateUtf8(line, maxPreviewBytes);
    const body = `{"truncated":true,"preview":${JSON.stringify(preview)}}`;
    if (Buffer.byteLength(`${body}\n`, "utf8") <= MAX_NDJSON_LINE_BYTES) return body;
    maxPreviewBytes = Math.floor(maxPreviewBytes * 0.85);
  }
  return '{"truncated":true,"preview":""}';
}
