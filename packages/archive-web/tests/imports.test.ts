import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC_DIR = resolve(import.meta.dirname, "..", "src");

const ALLOWED_EXTERNAL_PACKAGES: ReadonlySet<string> = new Set([
  "@modelcontextprotocol/sdk",
  "zod",
  "@councilalerts/shared",
  "@councilalerts/public-search-core",
  "@councilalerts/search-query-parser",
  "@councilalerts/public-portal",
  "pg",
  "hono",
  "@hono/node-server",
]);

function collectTsFiles(dir: string): readonly string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      files.push(full);
    }
  }
  return files.sort();
}

function extractModuleSpecifiers(filePath: string): readonly string[] {
  const sourceText = readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
  );
  const specifiers: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return specifiers;
}

function isAllowedSpecifier(specifier: string): boolean {
  if (specifier.startsWith("./") || specifier.startsWith("../")) return true;
  if (specifier.startsWith("node:")) return true;
  const packageName = specifier.startsWith("@")
    ? specifier.split("/").slice(0, 2).join("/")
    : (specifier.split("/")[0] ?? "");
  return ALLOWED_EXTERNAL_PACKAGES.has(packageName);
}

describe("archive-web/src import allowlist", () => {
  it("imports only the allowed archive packages, node builtins, and relative modules", () => {
    const files = collectTsFiles(SRC_DIR);
    expect(files.length).toBeGreaterThanOrEqual(5);

    const violations: string[] = [];
    for (const file of files) {
      for (const specifier of extractModuleSpecifiers(file)) {
        if (!isAllowedSpecifier(specifier)) {
          violations.push(`${file}: disallowed import "${specifier}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("rejects disallowed packages such as db and express", () => {
    expect(isAllowedSpecifier("@councilalerts/db")).toBe(false);
    expect(isAllowedSpecifier("@councilalerts/watcher")).toBe(false);
    expect(isAllowedSpecifier("express")).toBe(false);
    expect(isAllowedSpecifier("@councilalerts/shared")).toBe(true);
    expect(isAllowedSpecifier("@modelcontextprotocol/sdk")).toBe(true);
    expect(isAllowedSpecifier("@modelcontextprotocol/sdk/server/mcp.js")).toBe(true);
    expect(isAllowedSpecifier("zod")).toBe(true);
    expect(isAllowedSpecifier("@councilalerts/public-search-core")).toBe(true);
    expect(isAllowedSpecifier("@councilalerts/search-query-parser")).toBe(true);
    expect(isAllowedSpecifier("@councilalerts/public-portal")).toBe(true);
    expect(isAllowedSpecifier("@councilalerts/embed")).toBe(false);
    expect(isAllowedSpecifier("pg")).toBe(true);
    expect(isAllowedSpecifier("hono")).toBe(true);
    expect(isAllowedSpecifier("@hono/node-server")).toBe(true);
    expect(isAllowedSpecifier("node:http")).toBe(true);
    expect(isAllowedSpecifier("./routes.js")).toBe(true);
  });
});
