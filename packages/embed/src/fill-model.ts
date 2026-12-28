import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fillCommand, requireModelFiles } from "./local-model.js";
import type { PathExistsFn } from "./local-model.js";
import { MODEL_DTYPE, MODEL_FILES, MODEL_NAME } from "./model.js";
import { createPipelineEmbedTexts, importTransformers } from "./pipeline.js";
import type { PipelineLoad, TransformersImportFn } from "./pipeline.js";

export const FILL_USAGE =
  "usage: node packages/embed/dist/fill-model.js <model directory>\n" +
  `  (or: ${fillCommand("<model directory>")})\n`;

export const FILL_USAGE_EXIT = 2;

export interface FillDeps {

  readonly importModule: TransformersImportFn;

  readonly exists: PathExistsFn;
}

export const PRODUCTION_FILL_DEPS: FillDeps = Object.freeze({
  importModule: importTransformers,
  exists: existsSync,
});

export interface TextSink {
  write(text: string): boolean;
}

export interface FillHost {
  readonly argv: readonly string[];
  readonly stdout: TextSink;
  readonly stderr: TextSink;
  exitCode: number | string | null | undefined;
}

export async function fillModelDirectory(directory: string, deps: FillDeps): Promise<readonly string[]> {

  const embed = createPipelineEmbedTexts(
    deps.importModule,
    (): PipelineLoad => ({
      options: { dtype: MODEL_DTYPE, cache_dir: directory },
      env: { allowRemoteModels: true, localModelPath: directory },
    }),
  );
  await embed(["fill"]);
  requireModelFiles(directory, deps.exists);
  return MODEL_FILES.map((file: string): string => join(directory, MODEL_NAME, file));
}

export async function runFillModel(args: readonly string[], deps: FillDeps, host: FillHost): Promise<number> {
  const directory = args[0] ?? "";
  if (args.length !== 1 || directory === "") {
    host.stderr.write(FILL_USAGE);
    return FILL_USAGE_EXIT;
  }
  const files = await fillModelDirectory(directory, deps);
  const listed = files.map((file: string): string => `  ${file}\n`).join("");
  host.stdout.write(`filled ${directory} with ${MODEL_NAME}:\n${listed}`);
  return 0;
}

export async function bootFillModel(
  moduleUrl: string,
  host: FillHost,
  deps: FillDeps = PRODUCTION_FILL_DEPS,
): Promise<boolean> {
  const entry = host.argv[1];
  if (entry === undefined || resolve(entry) !== fileURLToPath(moduleUrl)) {
    return false;
  }
  host.exitCode = await runFillModel(host.argv.slice(2), deps, host);
  return true;
}

await bootFillModel(import.meta.url, process);
