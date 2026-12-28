import { formatErrorChain } from "./error-format.js";
import type { HttpClient, HttpResponse } from "./http/index.js";

export interface EmbedTextsFn {
  (texts: readonly string[]): Promise<readonly Float32Array[]>;
}

export interface VectorEntry<T> {
  readonly item: T;
  readonly vector: Float32Array;
}

export interface VectorSearchHit<T> {
  readonly item: T;
  readonly score: number;
}

export interface RankedItem {
  readonly name: string;
  readonly score: number;
}

export const HTTP_EMBED_MAX_BATCH_SIZE = 512;

export function createHttpEmbedTexts(
  baseUrl: string,
  apiKey: string,
  httpClient: HttpClient,
  maxBatchSize: number = HTTP_EMBED_MAX_BATCH_SIZE,
): EmbedTextsFn {
  if (
    !Number.isInteger(maxBatchSize) ||
    maxBatchSize < 1 ||
    maxBatchSize > HTTP_EMBED_MAX_BATCH_SIZE
  ) {
    throw new Error(
      `HTTP_EMBED_MAX_BATCH_SIZE_OUT_OF_BOUNDS: maxBatchSize must be an integer between 1 and ${String(HTTP_EMBED_MAX_BATCH_SIZE)}, got ${String(maxBatchSize)}`,
    );
  }
  const endpoint = `${baseUrl}/embed`;
  const postBatch = async (
    batch: readonly string[],
  ): Promise<readonly Float32Array[]> => {
    let response: HttpResponse;
    try {
      response = await httpClient.post(endpoint, {
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify(batch),
      });
    } catch (err: unknown) {

      throw new Error(
        `GPU embed service POST ${endpoint} failed: ${formatErrorChain(err)}`,
        { cause: err },
      );
    }
    if (response.status >= 300) {

      throw new Error(
        `GPU embed service POST ${endpoint} returned ${String(response.status)}: ${response.body.slice(0, 500)}`,
      );
    }
    const parsed: unknown = JSON.parse(response.body);
    if (!Array.isArray(parsed)) {
      throw new Error(
        `GPU embed service ${endpoint} returned non-array body: ${response.body.slice(0, 200)}`,
      );
    }
    if (parsed.length !== batch.length) {
      throw new Error(
        `GPU embed service ${endpoint} returned ${String(parsed.length)} vector(s) for ${String(batch.length)} input text(s)`,
      );
    }
    const vectors: Float32Array[] = [];
    for (let i = 0; i < parsed.length; i += 1) {
      const row: unknown = parsed[i];
      if (!Array.isArray(row)) {
        throw new Error(
          `GPU embed service ${endpoint} returned non-array element at index ${String(i)}`,
        );
      }
      const buf = new Float32Array(row.length);
      for (let j = 0; j < row.length; j += 1) {
        const v: unknown = row[j];
        if (typeof v !== "number") {
          throw new Error(
            `GPU embed service ${endpoint} returned non-number at [${String(i)}][${String(j)}]`,
          );
        }
        buf[j] = v;
      }
      vectors.push(buf);
    }
    return vectors;
  };
  return async (texts: readonly string[]): Promise<readonly Float32Array[]> => {
    if (texts.length <= maxBatchSize) {
      return postBatch(texts);
    }
    const vectors: Float32Array[] = [];
    for (let start = 0; start < texts.length; start += maxBatchSize) {
      const chunkVectors = await postBatch(
        texts.slice(start, start + maxBatchSize),
      );
      for (const vec of chunkVectors) {
        vectors.push(vec);
      }
    }
    return vectors;
  };
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const ai = a[i];
    const bi = b[i];
    if (ai === undefined || bi === undefined) continue;
    dot += ai * bi;
    normA += ai * ai;
    normB += bi * bi;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

export function flatVectorSearch<T>(
  queryVector: Float32Array,
  entries: readonly VectorEntry<T>[],
  topK: number,
): readonly VectorSearchHit<T>[] {
  const scored: VectorSearchHit<T>[] = [];
  for (const entry of entries) {
    scored.push({
      item: entry.item,
      score: cosineSimilarity(queryVector, entry.vector),
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

export function rrfMerge(
  rankedLists: readonly (readonly RankedItem[])[],
  k = 60,
  topK = 10,
): readonly RankedItem[] {
  const scores = new Map<string, number>();
  for (const list of rankedLists) {
    for (let rank = 0; rank < list.length; rank++) {
      const item = list[rank];
      if (item === undefined) continue;
      const prev = scores.get(item.name) ?? 0;
      scores.set(item.name, prev + 1 / (k + rank + 1));
    }
  }
  const merged = [...scores.entries()]
    .map(([name, score]) => ({ name, score: Math.round(score * 10000) / 10000 }))
    .sort((a, b) => b.score - a.score);
  return merged.slice(0, topK);
}
