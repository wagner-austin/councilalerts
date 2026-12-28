import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { versionedAppHtml } from "../src/asset-versions.js";

const directories: string[] = [];
const PAGE = '<link href="/app/portal.css">\n<!-- app asset versions -->\n<!-- end app asset versions -->\n<script type="module" src="/app/main.js"></script>\n';

function directory(html: string = PAGE): string {
  const root = mkdtempSync(join(tmpdir(), "app-versions-"));
  directories.push(root);
  writeFileSync(join(root, "index.html"), html);
  writeFileSync(join(root, "main.js"), 'import "./results.js";\n');
  writeFileSync(join(root, "results.js"), 'export const label = "one city";\n');
  writeFileSync(join(root, "portal.css"), "body { color: black; }\n");
  writeFileSync(join(root, "notes.txt"), "This is not an asset.\n");
  return root;
}

function version(html: string, name: string): string {
  const match = html.match(new RegExp(`/app/${name}\\?v=([a-f0-9]{16})`, "u"));
  if (match?.[1] === undefined) throw new Error(`missing version for ${name}`);
  return match[1];
}

afterEach(() => {
  for (const root of directories.splice(0)) rmSync(root, { recursive: true });
});

describe("app asset versions", () => {
  it("keeps the committed HTML's complete module map and CSS versions current", () => {
    const root = join(import.meta.dirname, "../src/app");
    const html = readFileSync(join(root, "index.html"), "utf8").replaceAll("\r\n", "\n");
    expect(versionedAppHtml(root), "run make version-app after changing an asset").toBe(html);
  });

  it("versions a changed dependency even when its importer and stylesheet are unchanged", () => {
    const root = directory();
    const first = versionedAppHtml(root);
    expect(first).toContain('"/app/main.js": "/app/main.js?v=');
    expect(first).toContain('"/app/results.js": "/app/results.js?v=');
    expect(first).toContain(`src="/app/main.js?v=${version(first, "main.js")}"`);
    expect(first).not.toContain("notes.txt");
    writeFileSync(join(root, "index.html"), first);
    expect(versionedAppHtml(root)).toBe(first);
    writeFileSync(join(root, "results.js"), 'export const label = "two cities";\n');
    const second = versionedAppHtml(root);
    expect(version(second, "results.js")).not.toBe(version(first, "results.js"));
    expect(version(second, "main.js")).toBe(version(first, "main.js"));
    expect(version(second, "portal.css")).toBe(version(first, "portal.css"));
    writeFileSync(join(root, "portal.css"), "body { color: blue; }\n");
    expect(version(versionedAppHtml(root), "portal.css")).not.toBe(version(first, "portal.css"));
  });

  it("keeps the two hosts' line-ending conventions at the same source version", () => {
    const root = directory();
    const first = versionedAppHtml(root);
    for (const name of ["index.html", "main.js", "results.js", "portal.css"]) {
      const path = join(root, name);
      writeFileSync(path, readFileSync(path, "utf8").replaceAll("\n", "\r\n"));
    }
    expect(versionedAppHtml(root)).toBe(first);
  });

  it.each([
    "<html></html>",
    "<!-- app asset versions -->",
    "<!-- end app asset versions --><!-- app asset versions -->",
    PAGE + "<!-- app asset versions -->",
  ])("refuses malformed version blocks without changing the file: %s", (html) => {
    const root = directory(html);
    expect(() => versionedAppHtml(root)).toThrow("APP_ASSET_MARKERS");
    expect(readFileSync(join(root, "index.html"), "utf8")).toBe(html);
  });

  it("refuses a stylesheet the page references but the image cannot serve", () => {
    const root = directory(PAGE.replace("portal.css", "missing.css"));
    expect(() => versionedAppHtml(root)).toThrow("APP_ASSET_MISSING: /app/missing.css");
  });

  it("propagates a missing source directory instead of producing an empty map", () => {
    expect(() => versionedAppHtml(join(directory(), "missing"))).toThrow("ENOENT");
  });
});
