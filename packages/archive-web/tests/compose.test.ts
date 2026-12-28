import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT_DIR = resolve(import.meta.dirname, "../../..");
const COMPOSE_FILE = resolve(ROOT_DIR, "docker-compose.yml");

const FORBIDDEN_PATTERNS: readonly RegExp[] = [
  /TAILNET|TAILSCALE/i,
  /EMBED_API_URL/,
  /external:\s*true/,
];

describe("root docker-compose.yml isolation", () => {
  it("declares the standalone services, pinned pgvector image, and required SITE_ORIGIN", () => {
    const rawText = readFileSync(COMPOSE_FILE, "utf8");
    expect(rawText).toContain("postgres:");
    expect(rawText).toContain("archive-api:");
    expect(rawText).toContain("search:");
    expect(rawText).toContain("watcher:");
    expect(rawText).toContain(
      "pgvector/pgvector:pg16-bookworm@sha256:074426f828739ebf16d1f67451d784117337662be1b699f255346cfbfbb7f281",
    );
    expect(rawText).toContain("SITE_ORIGIN: ${SITE_ORIGIN:?SITE_ORIGIN must be set}");

    for (const pattern of FORBIDDEN_PATTERNS) {
      expect(rawText).not.toMatch(pattern);
    }
  });
});
