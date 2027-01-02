import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT_DIR = resolve(import.meta.dirname, "../../..");
const COMPOSE_FILE = resolve(ROOT_DIR, "docker-compose.yml");
const PG_DOCKERFILE = resolve(ROOT_DIR, "schema/Dockerfile.postgres");

const FORBIDDEN_PATTERNS: readonly RegExp[] = [
  /TAILNET|TAILSCALE/i,
  /EMBED_API_URL/,
  /MCP_INTERNAL_KEY/,
  /external:\s*true/,
  /instance-\d+/i,
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
];

describe("root docker-compose.yml isolation", () => {
  it("declares the standalone read-only archive services and pinned Postgres 16 image", () => {
    const rawText = readFileSync(COMPOSE_FILE, "utf8");
    const pgDockerfileText = readFileSync(PG_DOCKERFILE, "utf8");
    expect(rawText).toContain("archive-pg:");
    expect(rawText).toContain("archive-api:");
    expect(rawText).toContain("archive-site:");
    expect(rawText).toContain("cloudflared:");
    expect(rawText).not.toContain("watcher:");
    expect(rawText).toContain("dockerfile: Dockerfile.postgres");
    expect(pgDockerfileText).toContain(
      "postgres:16-bookworm@sha256:13549a9e842d6c688c77087e518976f54fa998fb961eeb642e9f86ff0af27caa",
    );
    expect(pgDockerfileText).toContain("postgresql-16-rum");
    expect(rawText).toContain(
      "./schema/init.sql:/docker-entrypoint-initdb.d/01-init.sql:ro",
    );
    expect(rawText).toContain(
      "./schema/archive_search.sql:/docker-entrypoint-initdb.d/02-archive_search.sql:ro",
    );

    for (const pattern of FORBIDDEN_PATTERNS) {
      expect(rawText).not.toMatch(pattern);
    }
  });
});
