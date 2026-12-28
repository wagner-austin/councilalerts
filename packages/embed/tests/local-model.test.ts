import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EmbedModelError,
  EmbedModelErrorCode,
  MODEL_DIRECTORY_VARIABLE,
  MODEL_FILES,
  createLocalEmbedTexts,
  fillCommand,
  importTransformers,
  missingModelFiles,
  requireModelFiles,
  resolveModelDirectory,
} from "../src/index.js";
import type { PipelineOptions, TransformersImportFn } from "../src/index.js";

function writeModelFiles(directory: string, files: readonly string[]): void {
  for (const file of files) {
    const path = join(directory, "Xenova", "gte-small", file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "placeholder");
  }
}

interface RecordingModule {
  readonly importModule: TransformersImportFn;
  readonly calls: [string, string, PipelineOptions][];
  readonly imports: () => number;
  readonly env: Record<string, unknown>;
}

function recordingModule(): RecordingModule {
  const calls: [string, string, PipelineOptions][] = [];
  const env: Record<string, unknown> = {};
  let imports = 0;
  const importModule: TransformersImportFn = async () => {
    imports += 1;
    return {
      pipeline: async (task: string, model: string, options: PipelineOptions): Promise<unknown> => {
        calls.push([task, model, options]);
        return async (): Promise<unknown> => ({ tolist: (): number[][] => [[0.5, 0.5]] });
      },
      env,
    };
  };
  return { importModule, calls, imports: (): number => imports, env };
}

let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "councilalerts-embed-model-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("resolveModelDirectory", () => {
  it("reads EMBED_MODEL_DIR when it is set", () => {
    expect(resolveModelDirectory({ [MODEL_DIRECTORY_VARIABLE]: "/opt/models" })).toBe(
      "/opt/models",
    );
  });

  it("refuses an empty or unset EMBED_MODEL_DIR naming the fill command", () => {
    const refuseEmpty = (): string => resolveModelDirectory({ [MODEL_DIRECTORY_VARIABLE]: "" });
    expect(refuseEmpty).toThrow(EmbedModelError);
    expect(refuseEmpty).toThrow(
      "EMBED_MODEL_DIRECTORY_UNDECLARED: EMBED_MODEL_DIR is not set, so there is no " +
        "model directory to load Xenova/gte-small from. Export EMBED_MODEL_DIR naming a " +
        "directory filled with: npm run --workspace=@councilalerts/embed fill-model -- <directory>",
    );
    expect(() => resolveModelDirectory({})).toThrow(EmbedModelError);
  });
});

describe("missingModelFiles and requireModelFiles", () => {
  it("names every file of an empty directory, in MODEL_FILES order", () => {
    expect(missingModelFiles(root, existsSync)).toEqual([
      "config.json",
      "tokenizer.json",
      "tokenizer_config.json",
      "onnx/model.onnx",
    ]);
  });

  it("names only the files a partial directory lacks", () => {
    writeModelFiles(root, ["config.json", "tokenizer.json"]);
    expect(missingModelFiles(root, existsSync)).toEqual(["tokenizer_config.json", "onnx/model.onnx"]);
  });

  it("finds nothing missing in a full directory and admits it", () => {
    writeModelFiles(root, MODEL_FILES);
    expect(missingModelFiles(root, existsSync)).toEqual([]);
    expect(requireModelFiles(root, existsSync)).toBeUndefined();
  });

  it("refuses a directory lacking the weights with EMBED_MODEL_MISSING", () => {
    writeModelFiles(root, ["config.json", "tokenizer.json", "tokenizer_config.json"]);
    const refuse = (): void => requireModelFiles(root, existsSync);
    expect(refuse).toThrow(EmbedModelError);
    expect(refuse).toThrow(
      expect.objectContaining({
        code: EmbedModelErrorCode.Missing,
        name: "EmbedModelError",
        message: expect.stringContaining(`missing onnx/model.onnx under ${join(root, "Xenova/gte-small")}.`),
      }),
    );
  });
});

describe("createLocalEmbedTexts", () => {
  it("fails when the declared directory lacks gte-small before transformers.js loads", async () => {
    const directory = join(root, "models");
    const fake = recordingModule();
    const embed = createLocalEmbedTexts({ [MODEL_DIRECTORY_VARIABLE]: directory }, fake.importModule, existsSync);
    await expect(embed(["inbox"])).rejects.toThrow(
      `EMBED_MODEL_MISSING: Xenova/gte-small is not in the model directory ${directory}: missing ` +
        `config.json, tokenizer.json, tokenizer_config.json, onnx/model.onnx under ` +
        `${join(directory, "Xenova/gte-small")}. Remote fetch is off for this load, so nothing will ` +
        `download it; fill the directory once on this machine with: ` +
        `npm run --workspace=@councilalerts/embed fill-model -- ${directory}`,
    );
    expect(fake.imports()).toBe(0);
    expect(fillCommand(directory)).toBe(
      `npm run --workspace=@councilalerts/embed fill-model -- ${directory}`,
    );
  });

  it("fails an environment declaring no directory by name, before transformers.js loads", async () => {
    const fake = recordingModule();
    const embed = createLocalEmbedTexts({}, fake.importModule, existsSync);
    await expect(embed(["inbox"])).rejects.toThrow("EMBED_MODEL_DIRECTORY_UNDECLARED: ");
    expect(fake.imports()).toBe(0);
  });

  it("loads a full directory as transformers.js's cache with local_files_only, remote models off and the local path set", async () => {
    writeModelFiles(root, MODEL_FILES);
    const fake = recordingModule();
    const embed = createLocalEmbedTexts({ [MODEL_DIRECTORY_VARIABLE]: root }, fake.importModule, existsSync);
    const vectors = await embed(["inbox"]);
    expect(vectors.map((v: Float32Array): number[] => Array.from(v))).toEqual([[0.5, 0.5]]);
    expect(fake.calls).toEqual([
      ["feature-extraction", "Xenova/gte-small", { dtype: "fp32", cache_dir: root, local_files_only: true }],
    ]);
    expect(fake.env).toEqual({ allowRemoteModels: false, localModelPath: root });
  });

  it("refuses a module without an env object by name, before pipeline() is asked", async () => {
    writeModelFiles(root, MODEL_FILES);
    const calls: string[] = [];
    const importModule: TransformersImportFn = async () => ({
      pipeline: async (task: string): Promise<unknown> => {
        calls.push(task);
        return async (): Promise<unknown> => ({ tolist: (): number[][] => [[0.5, 0.5]] });
      },
    });
    const embed = createLocalEmbedTexts({ [MODEL_DIRECTORY_VARIABLE]: root }, importModule, existsSync);
    await expect(embed(["inbox"])).rejects.toThrow("@huggingface/transformers missing 'env' export");
    expect(calls).toEqual([]);
  });

  it("is refused by the real transformers.js instead of fetching when a file is absent", async () => {
    const embed = createLocalEmbedTexts(
      { [MODEL_DIRECTORY_VARIABLE]: root },
      importTransformers,
      (): boolean => true,
    );
    await expect(embed(["inbox"])).rejects.toThrow(
      /^`local_files_only=true` or `env\.allowRemoteModels=false` and file was not found locally at ".*\/Xenova\/gte-small\/(config|tokenizer|tokenizer_config)\.json"\.$/,
    );
  }, 60_000);
});
