import { createHash } from "node:crypto";

const PAGE_SEPARATOR = "\u001e";

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

export function sha256HexOfStrings(values: readonly string[]): string {
  const hash = createHash("sha256");
  for (let i = 0; i < values.length; i++) {
    if (i > 0) {
      hash.update(PAGE_SEPARATOR, "utf8");
    }
    const value = values[i];
    if (value === undefined) {
      throw new Error(`sha256HexOfStrings: index ${String(i)} is undefined`);
    }
    hash.update(value, "utf8");
  }
  return hash.digest("hex");
}
