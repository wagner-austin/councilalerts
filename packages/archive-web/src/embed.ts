import {
  EMBEDDING_DIM,
  QUERY_PREFIX,
  createLocalEmbedTexts,
} from "@councilalerts/embed";
import type {
  EmbedTextsFn,
  ModelEnvironment,
  PathExistsFn,
  TransformersImportFn,
} from "@councilalerts/embed";

export interface ArchiveEmbedOptions {

  readonly embedTexts?: EmbedTextsFn;

  readonly importModule?: TransformersImportFn;

  readonly exists?: PathExistsFn;
}

export function formatHalfvecLiteral(
  vector: Float32Array | readonly number[],
): string {
  if (vector.length !== EMBEDDING_DIM) {
    throw new Error(
      `Expected ${String(EMBEDDING_DIM)}-dimensional embedding vector, got ${String(vector.length)}`,
    );
  }
  const values: number[] = [];
  for (const [i, value] of Array.from(vector).entries()) {
    if (!Number.isFinite(value)) {
      throw new Error(`Embedding vector contains non-finite value at index ${String(i)}`);
    }
    values.push(value);
  }
  return `[${values.join(",")}]`;
}

export function createArchiveEmbedQuery(
  environment: ModelEnvironment,
  options: ArchiveEmbedOptions = {},
): (text: string) => Promise<string | undefined> {
  const embedTexts =
    options.embedTexts ??
    createLocalEmbedTexts(environment, options.importModule, options.exists);
  return async (text: string): Promise<string | undefined> => {
    const vectors = await embedTexts([`${QUERY_PREFIX}${text}`]);
    const first = vectors[0];
    if (first === undefined) return undefined;
    return formatHalfvecLiteral(first);
  };
}
