import type { EmbedTextsFn } from "@councilalerts/shared";
import { MODEL_DTYPE } from "./model.js";
import { createPipelineEmbedTexts, importTransformers } from "./pipeline.js";
import type { PipelineLoad, TransformersImportFn } from "./pipeline.js";

export {
  DOCUMENT_PREFIX,
  EMBEDDING_DIM,
  MODEL_DTYPE,
  MODEL_FILES,
  MODEL_NAME,
  QUERY_PREFIX,
} from "./model.js";
export { batchEmbed, extractFloatArray, importTransformers, setModuleEnv } from "./pipeline.js";
export type { EmbedTextsFn } from "@councilalerts/shared";
export type {
  ModuleEnvFields,
  PipelineCallFn,
  PipelineLoad,
  PipelineOptions,
  TransformersImportFn,
} from "./pipeline.js";
export {
  EmbedModelError,
  EmbedModelErrorCode,
  MODEL_DIRECTORY_VARIABLE,
  createLocalEmbedTexts,
  fillCommand,
  missingModelFiles,
  requireModelFiles,
  resolveModelDirectory,
} from "./local-model.js";
export type { ModelEnvironment, PathExistsFn } from "./local-model.js";

export function createInProcEmbedTexts(
  importModule: TransformersImportFn = importTransformers,
): EmbedTextsFn {
  return createPipelineEmbedTexts(
    importModule,
    (): PipelineLoad => ({ options: { dtype: MODEL_DTYPE }, env: "library defaults" }),
  );
}
