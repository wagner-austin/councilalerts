import { describe, expect, it } from "vitest";
import { EMBEDDING_DIM } from "@councilalerts/embed";
import {
  createArchiveEmbedQuery,
  formatHalfvecLiteral,
} from "../src/embed.js";

function unitVector(firstValue: number): Float32Array {
  const vec = new Float32Array(EMBEDDING_DIM);
  vec[0] = firstValue;
  return vec;
}

describe("formatHalfvecLiteral", () => {
  it("formats a 384-element vector as a pgvector halfvec literal", () => {
    const vec = unitVector(0.5);
    const literal = formatHalfvecLiteral(vec);
    expect(literal.startsWith("[0.5,0,")).toBe(true);
    expect(literal.endsWith(",0]")).toBe(true);
    expect(literal.split(",")).toHaveLength(EMBEDDING_DIM);
  });

  it("refuses wrong dimensionality and non-finite components", () => {
    expect(() => formatHalfvecLiteral([1, 2, 3])).toThrow(/Expected 384-dimensional/);
    const bad = new Float32Array(EMBEDDING_DIM);
    bad[5] = Number.NaN;
    expect(() => formatHalfvecLiteral(bad)).toThrow(/non-finite value at index 5/);
  });
});

describe("createArchiveEmbedQuery", () => {
  it("delegates to an injected embedder and returns a halfvec literal or undefined", async () => {
    const seen: string[] = [];
    const embedQuery = createArchiveEmbedQuery(
      {},
      {
        embedTexts: async (texts) => {
          seen.push(...texts);
          return [unitVector(0.25)];
        },
      },
    );
    const literal = await embedQuery("budget");
    expect(seen).toEqual(["budget"]);
    expect(literal?.startsWith("[0.25,0,")).toBe(true);

    const emptyEmbed = createArchiveEmbedQuery(
      {},
      { embedTexts: async () => [] },
    );
    expect(await emptyEmbed("empty")).toBeUndefined();
  });

  it("wires createLocalEmbedTexts against EMBED_MODEL_DIR without remote downloads", async () => {
    const envRecord: Record<string, unknown> = {
      allowRemoteModels: true,
      localModelPath: "",
    };
    let receivedOptions: unknown;
    const embedQuery = createArchiveEmbedQuery(
      { EMBED_MODEL_DIR: "/models" },
      {
        exists: () => true,
        importModule: async (): Promise<Record<string, unknown>> => ({
          env: envRecord,
          pipeline: async (
            _task: string,
            _model: string,
            options: unknown,
          ): Promise<() => Promise<{ tolist: () => number[][] }>> => {
            receivedOptions = options;
            return async (): Promise<{ tolist: () => number[][] }> => ({
              tolist: (): number[][] => [Array.from(unitVector(0.75))],
            });
          },
        }),
      },
    );

    const literal = await embedQuery("housing");
    expect(literal?.startsWith("[0.75,0,")).toBe(true);
    expect(envRecord["allowRemoteModels"]).toBe(false);
    expect(envRecord["localModelPath"]).toBe("/models");
    expect(receivedOptions).toEqual({
      dtype: "fp32",
      cache_dir: "/models",
      local_files_only: true,
    });
  });
});
