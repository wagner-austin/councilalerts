import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";
import { requireNumber, requireRecord, requireString } from "@councilalerts/shared";

const FIXTURE_PATH: string = path.resolve(
  import.meta.dirname,
  "fixtures",
  "onbase-irvine-document-types.captured.json",
);

function loadFixtureRecord(): Readonly<Record<string, unknown>> {
  const raw: unknown = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf-8"));
  return requireRecord(raw, "onbase doc-type fixture");
}

function loadCapturedDocTypes(): ReadonlyMap<number, string> {
  const rec = loadFixtureRecord();
  const list = rec["docTypes"];
  if (!Array.isArray(list)) {
    throw new Error("doc-type fixture missing the docTypes array");
  }
  const out = new Map<number, string>();
  for (const [i, entry] of list.entries()) {
    const t = requireRecord(entry, `docTypes[${String(i)}]`);
    out.set(
      requireNumber(t["id"], `docTypes[${String(i)}].id`),
      requireString(t["name"], `docTypes[${String(i)}].name`),
    );
  }
  return out;
}

function collectObpaSources(): readonly {
  readonly watcherName: string;
  readonly docTypeId: number;
  readonly suffix: string;
}[] {
  const out: {
    watcherName: string;
    docTypeId: number;
    suffix: string;
  }[] = [];
  for (const body of SOURCE_REGISTRY) {
    for (const src of body.documentSources ?? []) {
      if (src.sourceType !== "onbase_obpa") continue;
      const cfg = src.sourceConfig;
      const docTypeId = cfg["docTypeId"];
      if (typeof docTypeId !== "number") {
        throw new Error(
          `${src.watcherName}: onbase_obpa sourceConfig.docTypeId must be a number`,
        );
      }

      const suffix = src.watcherName.slice(
        src.watcherName.lastIndexOf("-") + 1,
      );
      out.push({ watcherName: src.watcherName, docTypeId, suffix });
    }
  }
  return out;
}

const SUFFIX_TO_DOCTYPE_KEYWORD: ReadonlyMap<string, string> = new Map([
  ["agendas", "AGENDA"],
  ["minutes", "MINUTES"],
  ["resolutions", "RESOLUTIONS"],
  ["ordinances", "ORDINANCES"],
]);

describe("onbase_obpa docTypeId registry guard", () => {
  it("captures a non-empty doc-type taxonomy with provenance", () => {
    const rec = loadFixtureRecord();
    const provenance = rec["provenance"];
    if (typeof provenance !== "string" || provenance.length < 40) {
      throw new Error(
        "fixture provenance must be a descriptive string naming the capture source",
      );
    }
    expect(provenance).toMatch(/OnBase\/api\/DocumentType/);
    expect(rec["captured"]).toBe("2026-08-01");
    expect(loadCapturedDocTypes().size).toBe(47);
  });

  it("declares at least one onbase_obpa source (guard is not vacuous)", () => {
    expect(collectObpaSources().length).toBeGreaterThanOrEqual(2);
  });

  it("every declared docTypeId exists in the captured taxonomy", () => {
    const types = loadCapturedDocTypes();
    const unknown = collectObpaSources()
      .filter((s) => !types.has(s.docTypeId))
      .map((s) => `${s.watcherName} -> docTypeId ${String(s.docTypeId)}`);
    expect(unknown).toEqual([]);
  });

  it("every docTypeId's name matches the watcher's artifact class", () => {
    const types = loadCapturedDocTypes();
    const mismatched: string[] = [];
    for (const src of collectObpaSources()) {
      const name = types.get(src.docTypeId);
      if (name === undefined) continue;
      const keyword = SUFFIX_TO_DOCTYPE_KEYWORD.get(src.suffix);
      if (keyword === undefined) {
        mismatched.push(
          `${src.watcherName}: unrecognised suffix "${src.suffix}"`,
        );
        continue;
      }
      if (!name.toUpperCase().includes(keyword)) {
        mismatched.push(
          `${src.watcherName}: docTypeId ${String(src.docTypeId)} is "${name}", expected a ${keyword} type`,
        );
      }
    }
    expect(mismatched).toEqual([]);
  });

  it("pins council minutes to 222, the id the 2026-08-01 audit corrected", () => {
    const council = collectObpaSources().find(
      (s) => s.watcherName === "irvine-council-obpa-minutes",
    );
    if (council === undefined) {
      throw new Error("irvine-council-obpa-minutes is no longer declared");
    }
    expect(council.docTypeId).toBe(222);
    expect(loadCapturedDocTypes().get(222)).toBe("CITY COUNCIL - MINUTES");
  });
});
