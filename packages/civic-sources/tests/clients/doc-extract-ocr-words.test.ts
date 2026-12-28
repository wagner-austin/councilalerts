import { describe, expect, it } from "vitest";
import { decodeOcrPageWords, decodeOcrWordsAnswer, encodeOcrPageWords } from "../../src/clients/doc-extract-ocr/words.js";

describe("decodeOcrWordsAnswer", () => {
  it("retains the page index and rotation from a complete response", () => {
    const words = decodeOcrWordsAnswer('{"kind":"batch","pages":{"3":{"rotation":90,"words":[]}}}\n{"kind":"end","batches":1}\n');
    expect([...words]).toEqual([[3, { rotation: 90, words: [] }]]);
  });

  it("refuses an answer that ends with no closing line, as a truncated stream", () => {

    expect(() => decodeOcrWordsAnswer('{"kind":"batch","pages":{}}\n{"kind":"batch","pages":{}}\n')).toThrow(
      /^OCR_STREAM_TRUNCATED: the answer ended after 2 batches with no closing line$/,
    );
  });

  it("refuses a closing line that counts other than the batches read", () => {
    expect(() => decodeOcrWordsAnswer('{"kind": "end", "batches": 1}\n')).toThrow(
      /^OCR_STREAM_TRUNCATED: the closing line counts 1 batches, 0 were read$/,
    );
  });

  it.each([
    ["a line that is not an object", "[1]\n", /line 0 must be an object/],
    ["a kind it does not know", '{"kind": "page"}\n', /line 0 is neither a batch nor the closing line/],
    ["a batch whose pages are not an object", '{"kind": "batch", "pages": []}\n', /line 0 is neither a batch/],
    ["a page key that is not an index", '{"kind": "batch", "pages": {"x": {}}}\n', /names page x, not a 0-based page index/],
    ["a page that is not an object", '{"kind": "batch", "pages": {"0": 3}}\n', /OCR answer page 0 must be an object/],
    [
      "a word that is not five entries",
      '{"kind": "batch", "pages": {"0": {"rotation": 0, "words": [[0.1, "A"]]}}}\n',
      /words\[0\] must be \[x0, y0, x1, y1, value\]/,
    ],
    [
      "a word edge that is not a number",
      '{"kind": "batch", "pages": {"0": {"rotation": 0, "words": [["0.1", 0.2, 0.3, 0.4, "A"]]}}}\n',
      /words\[0\]\.x0/,
    ],
  ])("refuses %s", (_case, body, message) => {
    expect(() => decodeOcrWordsAnswer(body)).toThrow(message);
  });
});

describe("encodeOcrPageWords", () => {
  it("writes a page in the wire's shape, which decodes to the same page", () => {
    const page = { rotation: 90, words: [{ x0: 0.5, y0: 0.1, x1: 0.6, y1: 0.12, value: "1." }] };

    const encoded = encodeOcrPageWords(page);

    const stored = { rotation: 90, words: [[0.5, 0.1, 0.6, 0.12, "1."]] };
    expect(encoded).toEqual(stored);
    expect(decodeOcrPageWords(stored, "stored page 3")).toEqual(page);
  });

  it("names the field of a stored page that is not an object", () => {
    expect(() => decodeOcrPageWords(null, "stored page 3")).toThrow(/^stored page 3 must be an object$/);
  });
});
