import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, mkdirSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SEARCH_DIR = resolve(import.meta.dirname, "..");
const ENTRYPOINT = join(SEARCH_DIR, "docker-entrypoint.sh");

function runEntrypoint(env: Record<string, string | undefined>): {
  status: number;
  stderr: string;
} {
  try {
    execFileSync("sh", [ENTRYPOINT], {
      env: { PATH: process.env["PATH"] ?? "", ...env },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stderr: "" };
  } catch (err: unknown) {
    const failed = err as { status?: number; stderr?: string };
    return {
      status: failed.status ?? 1,
      stderr: String(failed.stderr ?? ""),
    };
  }
}

describe("docker-entrypoint.sh SITE_ORIGIN guard", () => {
  it("refuses startup when SITE_ORIGIN is unset or empty", () => {
    const unsetResult = runEntrypoint({ ENTRYPOINT_RENDER_ONLY: "1" });
    expect(unsetResult.status).toBe(1);
    expect(unsetResult.stderr).toContain("SITE_ORIGIN_MISSING");

    const emptyResult = runEntrypoint({
      SITE_ORIGIN: "",
      ENTRYPOINT_RENDER_ONLY: "1",
    });
    expect(emptyResult.status).toBe(1);
    expect(emptyResult.stderr).toContain("SITE_ORIGIN_MISSING");
  });

  it("refuses malformed SITE_ORIGIN values", () => {
    for (const bad of [
      "example.com",
      "ftp://example.com",
      "https://example.com/",
      "https://example.com/subpath",
      "https://example.com bad",
      'https://example.com"onclick=1',
      "https://",
    ]) {
      const res = runEntrypoint({
        SITE_ORIGIN: bad,
        ENTRYPOINT_RENDER_ONLY: "1",
      });
      expect(res.status, bad).toBe(1);
      expect(res.stderr, bad).toContain("SITE_ORIGIN_INVALID");
    }
  });

  it("renders SITE_ORIGIN into index.html, api-docs.html, and llms.txt", () => {
    const work = mkdtempSync(join(tmpdir(), "search-entrypoint-"));
    try {
      const tmplDir = join(work, "templates");
      const htmlDir = join(work, "html");
      const confPath = join(work, "default.conf");
      mkdirSync(tmplDir);
      mkdirSync(htmlDir);
      copyFileSync(join(SEARCH_DIR, "src/app/index.html"), join(tmplDir, "index.html"));
      copyFileSync(join(SEARCH_DIR, "src/api-docs.html"), join(tmplDir, "api-docs.html"));
      copyFileSync(join(SEARCH_DIR, "src/llms.txt"), join(tmplDir, "llms.txt"));

      const res = runEntrypoint({
        SITE_ORIGIN: "https://archive.example.com",
        TEMPLATE_DIR: tmplDir,
        HTML_DIR: htmlDir,
        NGINX_TEMPLATE: join(SEARCH_DIR, "nginx.conf.template"),
        NGINX_CONF: confPath,
        ENTRYPOINT_RENDER_ONLY: "1",
      });
      expect(res.status).toBe(0);
      for (const name of ["index.html", "api-docs.html", "llms.txt"]) {
        const rendered = readFileSync(join(htmlDir, name), "utf8");
        expect(rendered).toContain("https://archive.example.com");
        expect(rendered).not.toContain("${SITE_ORIGIN}");
      }
      expect(readFileSync(confPath, "utf8")).toContain("archive-api:8000");
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});
