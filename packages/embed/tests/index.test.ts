import { beforeAll, describe, expect, it } from "vitest";
import {
  DOCUMENT_PREFIX,
  EMBEDDING_DIM,
  MODEL_NAME,
  QUERY_PREFIX,
  batchEmbed,
  createInProcEmbedTexts,
  createLocalEmbedTexts,
  extractFloatArray,
} from "../src/index.js";
import type { EmbedTextsFn, PipelineCallFn, PipelineOptions } from "../src/index.js";

describe("embedding constants", () => {
  it("EMBEDDING_DIM is 384", () => {
    expect(EMBEDDING_DIM).toBe(384);
  });

  it("MODEL_NAME is gte-small", () => {
    expect(MODEL_NAME).toBe("Xenova/gte-small");
  });

  it("QUERY_PREFIX is empty (gte-small needs no prefix)", () => {
    expect(QUERY_PREFIX).toBe("");
  });

  it("DOCUMENT_PREFIX is empty", () => {
    expect(DOCUMENT_PREFIX).toBe("");
  });
});

describe("extractFloatArray", () => {
  it("extracts Float32Array from Xenova-style tensor output", () => {
    const fakeTensor = {
      tolist: (): number[][] => [[0.1, 0.2, 0.3]],
    };
    const result = extractFloatArray(fakeTensor);
    expect(result).toBeInstanceOf(Float32Array);
    expect(result?.length).toBe(3);
    expect(Math.abs((result?.[0] ?? 0) - 0.1)).toBeLessThan(0.001);
  });

  it("returns undefined for null input", () => {
    expect(extractFloatArray(null)).toBe(undefined);
  });

  it("returns undefined for non-object input", () => {
    expect(extractFloatArray("string")).toBe(undefined);
  });

  it("returns undefined when tolist is missing", () => {
    expect(extractFloatArray({ other: true })).toBe(undefined);
  });

  it("returns undefined when tolist is not a function", () => {
    expect(extractFloatArray({ tolist: 42 })).toBe(undefined);
  });

  it("returns undefined when tolist returns non-array", () => {
    expect(extractFloatArray({ tolist: () => "bad" })).toBe(undefined);
  });

  it("returns undefined when tolist returns empty nested array", () => {
    expect(extractFloatArray({ tolist: () => ["not-an-array"] })).toBe(undefined);
  });

  it("returns undefined when inner array has no numbers", () => {
    expect(extractFloatArray({ tolist: () => [["a", "b"]] })).toBe(undefined);
  });
});

describe("batchEmbed", () => {
  it("embeds multiple texts and returns Float32Array[]", async () => {
    const fakePipe: PipelineCallFn = async (_text: string) => ({
      tolist: () => [[1.0, 2.0, 3.0]],
    });
    const results = await batchEmbed(fakePipe, ["hello", "world"]);
    expect(results).toHaveLength(2);
    expect(results[0]).toBeInstanceOf(Float32Array);
    expect(results[1]).toBeInstanceOf(Float32Array);
  });

  it("skips texts that produce undefined vectors", async () => {
    let callCount = 0;
    const fakePipe: PipelineCallFn = async (_text: string) => {
      callCount++;
      if (callCount === 2) return null;
      return { tolist: () => [[1.0]] };
    };
    const results = await batchEmbed(fakePipe, ["ok", "bad", "ok"]);
    expect(results).toHaveLength(2);
  });

  it("returns empty array for empty input", async () => {
    const fakePipe: PipelineCallFn = async () => ({ tolist: () => [[1.0]] });
    const results = await batchEmbed(fakePipe, []);
    expect(results).toHaveLength(0);
  });
});

describe("type exports", () => {
  it("EmbedTextsFn is callable", async () => {
    const fn: EmbedTextsFn = async (texts) =>
      texts.map(() => new Float32Array([1]));
    const result = await fn(["test"]);
    expect(result).toHaveLength(1);
  });
});

describe("createInProcEmbedTexts (DI error branches)", () => {
  it("throws when module is missing the pipeline export", async () => {
    const embedFn = createInProcEmbedTexts(
      async () => ({ other: "no-pipeline-here" }),
    );
    await expect(embedFn(["test"])).rejects.toThrow(
      "@huggingface/transformers missing 'pipeline' export",
    );
  });

  it("throws when pipeline() does not return a callable", async () => {
    const embedFn = createInProcEmbedTexts(
      async () => ({
        pipeline: async (): Promise<string> => "not-a-function",
      }),
    );
    await expect(embedFn(["test"])).rejects.toThrow(
      "pipeline() did not return a callable",
    );
  });

  it("caches the pipeline after the first call (cache-hit branch)", async () => {

    let importCount = 0;
    const factoryCalls: [string, string, PipelineOptions][] = [];
    const tensor: Readonly<{ tolist: () => readonly (readonly number[])[] }> = {
      tolist: (): readonly (readonly number[])[] => [[1, 2, 3]],
    };
    const fakeRawPipe = async (
      _text: string,
      _opts: Readonly<{ pooling: string; normalize: boolean }>,
    ): Promise<unknown> => tensor;
    const embedFn = createInProcEmbedTexts(async () => {
      importCount += 1;
      return {
        pipeline: async (
          task: string,
          model: string,
          opts: PipelineOptions,
        ): Promise<unknown> => {
          factoryCalls.push([task, model, opts]);
          return fakeRawPipe;
        },
      };
    });

    const first = await embedFn(["first"]);
    const second = await embedFn(["second"]);

    expect(importCount).toBe(1);

    expect(factoryCalls).toEqual([["feature-extraction", "Xenova/gte-small", { dtype: "fp32" }]]);
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(Array.from(first[0] ?? new Float32Array())).toEqual([1, 2, 3]);
    expect(Array.from(second[0] ?? new Float32Array())).toEqual([1, 2, 3]);
  });

  it("defers the real module's import to the first call when no loader is given", () => {

    const embedFn: EmbedTextsFn = createInProcEmbedTexts();
    expect(embedFn).toBeTypeOf("function");
    expect(embedFn.length).toBe(1);
  });
});

describe.skipIf((process.env["EMBED_MODEL_DIR"] ?? "") === "")(
  "createLocalEmbedTexts (real gte-small model, remote fetch off)",
  () => {

  const embedFn = createLocalEmbedTexts(process.env);

  beforeAll(async () => {
    await embedFn(["warmup"]);
  }, 60_000);

  it("returns 384-dim normalized embeddings", async () => {
    const results = await embedFn(["hello world"]);
    expect(results.length).toBe(1);
    const vec = results[0];
    if (vec === undefined) throw new Error("expected embedding");
    expect(vec.length).toBe(384);
    const norm = Math.sqrt(vec.reduce((s: number, v: number) => s + v * v, 0));
    expect(Math.abs(norm - 1.0)).toBeLessThan(0.01);
  });
});

