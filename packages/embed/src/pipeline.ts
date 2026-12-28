import type { EmbedTextsFn } from "@councilalerts/shared";
import { MODEL_NAME } from "./model.js";

export interface PipelineCallFn {
  (text: string): Promise<unknown>;
}

export interface TransformersImportFn {
  (): Promise<Record<string, unknown>>;
}

export interface PipelineOptions {
  readonly dtype: string;
  readonly cache_dir?: string;
  readonly local_files_only?: boolean;
}

export interface ModuleEnvFields {
  readonly allowRemoteModels: boolean;
  readonly localModelPath: string;
}

export interface PipelineLoad {
  readonly options: PipelineOptions;

  readonly env: ModuleEnvFields | "library defaults";
}

export function setModuleEnv(mod: Record<string, unknown>, fields: ModuleEnvFields): void {
  const env: unknown = mod["env"];
  if (typeof env !== "object" || env === null) {
    throw new Error("@huggingface/transformers missing 'env' export");
  }
  Reflect.set(env, "allowRemoteModels", fields.allowRemoteModels);
  Reflect.set(env, "localModelPath", fields.localModelPath);
}

export function extractFloatArray(output: unknown): Float32Array | undefined {
  if (typeof output !== "object" || output === null) {
    return undefined;
  }
  if (!("tolist" in output)) {
    return undefined;
  }
  const tolistProp: unknown = Reflect.get(output, "tolist");
  if (typeof tolistProp !== "function") {
    return undefined;
  }
  const tolistFn: () => unknown = tolistProp.bind(output);
  const nested: unknown = tolistFn();
  if (!Array.isArray(nested)) {
    return undefined;
  }
  const first: unknown = nested[0];
  if (!Array.isArray(first)) {
    return undefined;
  }
  const nums: number[] = [];
  for (const v of first) {
    if (typeof v === "number") {
      nums.push(v);
    }
  }
  if (nums.length === 0) {
    return undefined;
  }
  return new Float32Array(nums);
}

export async function batchEmbed(
  pipeFn: PipelineCallFn,
  texts: readonly string[],
): Promise<readonly Float32Array[]> {
  const results: Float32Array[] = [];
  for (const text of texts) {
    const output = await pipeFn(text);
    const vec = extractFloatArray(output);
    if (vec !== undefined) {
      results.push(vec);
    }
  }
  return results;
}

export async function importTransformers(): Promise<Record<string, unknown>> {
  return { ...(await import("@huggingface/transformers")) };
}

export function createPipelineEmbedTexts(
  importModule: TransformersImportFn,
  resolveLoad: () => PipelineLoad,
): EmbedTextsFn {
  let pipeFn: PipelineCallFn | null = null;
  return async (texts: readonly string[]): Promise<readonly Float32Array[]> => {
    if (pipeFn === null) {
      const load = resolveLoad();
      const mod = await importModule();
      if (load.env !== "library defaults") {
        setModuleEnv(mod, load.env);
      }
      const pipelineFactory = mod["pipeline"];
      if (typeof pipelineFactory !== "function") {
        throw new Error("@huggingface/transformers missing 'pipeline' export");
      }
      const rawPipe: unknown = await pipelineFactory("feature-extraction", MODEL_NAME, load.options);
      if (typeof rawPipe !== "function") {
        throw new Error("pipeline() did not return a callable");
      }
      pipeFn = async (text: string): Promise<unknown> => rawPipe(text, { pooling: "mean", normalize: true });
    }
    return batchEmbed(pipeFn, texts);
  };
}
