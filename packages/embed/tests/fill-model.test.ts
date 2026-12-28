import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FILL_USAGE,
  FILL_USAGE_EXIT,
  PRODUCTION_FILL_DEPS,
  bootFillModel,
  fillModelDirectory,
  runFillModel,
} from "../src/fill-model.js";
import type { FillDeps, FillHost } from "../src/fill-model.js";
import { MODEL_FILES, importTransformers } from "../src/index.js";
import type { PipelineOptions } from "../src/index.js";

interface DownloadRecord {
  readonly options: PipelineOptions[];

  readonly env: Record<string, unknown>;
}

function downloadingDeps(files: readonly string[], record: DownloadRecord): FillDeps {
  return {
    importModule: async () => ({
      pipeline: async (_task: string, model: string, options: PipelineOptions): Promise<unknown> => {
        record.options.push(options);
        for (const file of files) {
          const path = join(options.cache_dir ?? "", model, file);
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, "downloaded");
        }
        return async (): Promise<unknown> => ({ tolist: (): number[][] => [[1]] });
      },
      env: record.env,
    }),
    exists: existsSync,
  };
}

interface CapturedHost extends FillHost {
  readonly out: string[];
  readonly err: string[];
}

function capturedHost(argv: readonly string[]): CapturedHost {
  const out: string[] = [];
  const err: string[] = [];
  return {
    argv,
    out,
    err,
    stdout: { write: (text: string): boolean => out.push(text) > 0 },
    stderr: { write: (text: string): boolean => err.push(text) > 0 },
    exitCode: undefined,
  };
}

const MODULE_URL = new URL("../src/fill-model.ts", import.meta.url).href;

let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "councilalerts-embed-fill-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("fillModelDirectory", () => {
  it("loads with the directory as the cache, remote fetch left on, and returns every model file", async () => {
    const record: DownloadRecord = { options: [], env: {} };
    const files = await fillModelDirectory(root, downloadingDeps(MODEL_FILES, record));
    expect(record.options).toEqual([{ dtype: "fp32", cache_dir: root }]);

    expect(record.env).toEqual({ allowRemoteModels: true, localModelPath: root });
    expect(files).toEqual(MODEL_FILES.map((file: string): string => join(root, "Xenova/gte-small", file)));
    expect(files.every((path: string): boolean => existsSync(path))).toBe(true);
  });

  it("refuses a load that left a model file absent", async () => {
    const record: DownloadRecord = { options: [], env: {} };
    await expect(
      fillModelDirectory(root, downloadingDeps(["config.json", "tokenizer.json", "tokenizer_config.json"], record)),
    ).rejects.toThrow(`EMBED_MODEL_MISSING: Xenova/gte-small is not in the model directory ${root}: missing onnx/model.onnx`);
  });
});

describe("runFillModel", () => {
  it("fills the one directory it is given and reports each file", async () => {
    const host = capturedHost(["node", "fill-model.js", root]);
    const code = await runFillModel([root], downloadingDeps(MODEL_FILES, { options: [], env: {} }), host);
    expect(code).toBe(0);
    expect(host.err).toEqual([]);
    expect(host.out).toEqual([
      `filled ${root} with Xenova/gte-small:\n` +
        MODEL_FILES.map((file: string): string => `  ${join(root, "Xenova/gte-small", file)}\n`).join(""),
    ]);
  });

  it.each([[[]], [[""]], [["a", "b"]]])("refuses arguments %j with the usage line", async (args: string[]) => {
    const record: DownloadRecord = { options: [], env: {} };
    const host = capturedHost(["node", "fill-model.js", ...args]);
    expect(await runFillModel(args, downloadingDeps(MODEL_FILES, record), host)).toBe(FILL_USAGE_EXIT);
    expect(host.err).toEqual([FILL_USAGE]);
    expect(host.out).toEqual([]);
    expect(record.options).toEqual([]);
  });

  it("names the workspace fill command in its usage line", () => {
    expect(FILL_USAGE).toBe(
      "usage: node packages/embed/dist/fill-model.js <model directory>\n" +
        "  (or: npm run --workspace=@councilalerts/embed fill-model -- <model directory>)\n",
    );
  });
});

describe("bootFillModel", () => {
  it("runs nothing when the module is imported rather than run", async () => {
    const host = capturedHost(["node", "vitest.mjs", root]);
    expect(await bootFillModel(MODULE_URL, host)).toBe(false);
    expect(host.exitCode).toBeUndefined();
    expect(host.out).toEqual([]);
  });

  it("runs nothing for a host with no script argument", async () => {
    const host = capturedHost(["node"]);
    expect(await bootFillModel(MODULE_URL, host)).toBe(false);
  });

  it("fills the directory and sets the exit code when the module is the entry point", async () => {
    const host = capturedHost(["node", fileURLToPath(MODULE_URL), root]);
    expect(await bootFillModel(MODULE_URL, host, downloadingDeps(MODEL_FILES, { options: [], env: {} }))).toBe(true);
    expect(host.exitCode).toBe(0);
    expect(existsSync(join(root, "Xenova/gte-small/onnx/model.onnx"))).toBe(true);
  });

  it("sets the usage exit code when run without a directory", async () => {
    const host = capturedHost(["node", fileURLToPath(MODULE_URL)]);
    expect(await bootFillModel(MODULE_URL, host, downloadingDeps(MODEL_FILES, { options: [], env: {} }))).toBe(true);
    expect(host.exitCode).toBe(FILL_USAGE_EXIT);
  });

  it("wires the real module and the real filesystem in production", () => {
    expect(PRODUCTION_FILL_DEPS).toEqual({ importModule: importTransformers, exists: existsSync });
    expect(Object.isFrozen(PRODUCTION_FILL_DEPS)).toBe(true);
  });
});
