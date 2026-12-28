export const MODEL_NAME = "Xenova/gte-small";

export const EMBEDDING_DIM = 384;

export const QUERY_PREFIX = "";

export const DOCUMENT_PREFIX = "";

export const MODEL_DTYPE = "fp32";

export const MODEL_FILES: readonly string[] = Object.freeze([
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "onnx/model.onnx",
]);
