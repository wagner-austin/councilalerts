import { existsSync } from "node:fs";
import { join } from "node:path";
import type { EmbedTextsFn } from "@councilalerts/shared";
import { MODEL_DTYPE, MODEL_FILES, MODEL_NAME } from "./model.js";
import { createPipelineEmbedTexts, importTransformers } from "./pipeline.js";
import type { PipelineLoad, TransformersImportFn } from "./pipeline.js";

export enum EmbedModelErrorCode {
  DirectoryUndeclared = "EMBED_MODEL_DIRECTORY_UNDECLARED",
  Missing = "EMBED_MODEL_MISSING",
}

export class EmbedModelError extends Error {
  readonly code: EmbedModelErrorCode;

  constructor(code: EmbedModelErrorCode, detail: string) {
    super(`${code}: ${detail}`);
    this.name = "EmbedModelError";
    this.code = code;
  }
}

export const MODEL_DIRECTORY_VARIABLE = "EMBED_MODEL_DIR";

export interface ModelEnvironment {
  readonly [name: string]: string | undefined;
}

export interface PathExistsFn {
  (path: string): boolean;
}

export function fillCommand(directory: string): string {
  return `npm run --workspace=@councilalerts/embed fill-model -- ${directory}`;
}

export function resolveModelDirectory(environment: ModelEnvironment): string {
  const declared = environment[MODEL_DIRECTORY_VARIABLE] ?? "";
  if (declared !== "") {
    return declared;
  }
  throw new EmbedModelError(
    EmbedModelErrorCode.DirectoryUndeclared,
    `${MODEL_DIRECTORY_VARIABLE} is not set, so there is no ` +
      `model directory to load ${MODEL_NAME} from. Export ` +
      `${MODEL_DIRECTORY_VARIABLE} naming a directory filled with: ${fillCommand("<directory>")}`,
  );
}

export function missingModelFiles(directory: string, exists: PathExistsFn): readonly string[] {
  return MODEL_FILES.filter((file: string): boolean => !exists(join(directory, MODEL_NAME, file)));
}

export function requireModelFiles(directory: string, exists: PathExistsFn): void {
  const missing = missingModelFiles(directory, exists);
  if (missing.length > 0) {
    throw new EmbedModelError(
      EmbedModelErrorCode.Missing,
      `${MODEL_NAME} is not in the model directory ${directory}: missing ` +
        `${missing.join(", ")} under ${join(directory, MODEL_NAME)}. Remote fetch is off for ` +
        `this load, so nothing will download it; fill the directory once on this machine ` +
        `with: ${fillCommand(directory)}`,
    );
  }
}

export function createLocalEmbedTexts(
  environment: ModelEnvironment,
  importModule: TransformersImportFn = importTransformers,
  exists: PathExistsFn = existsSync,
): EmbedTextsFn {
  return createPipelineEmbedTexts(importModule, (): PipelineLoad => {
    const directory = resolveModelDirectory(environment);
    requireModelFiles(directory, exists);
    return {
      options: { dtype: MODEL_DTYPE, cache_dir: directory, local_files_only: true },
      env: { allowRemoteModels: false, localModelPath: directory },
    };
  });
}
