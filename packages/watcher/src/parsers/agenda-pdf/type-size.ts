import type { AgendaPdfLine } from "./lines.js";
import { OCR_FONT } from "./ocr-pages.js";

const TALL_TOP = 0.72;

const SHORT_TOP = 0.52;

const DESCENT = 0.21;

const TALL_GLYPH = /[A-Z0-9bdfhijklt'"!?&%$#@/\\()[\]{}|]/;

const DEEP_GLYPH = /[gjpqy,;()[\]{}|]/;

export function typeSize(height: number, line: AgendaPdfLine): number {
  if (line.firstFont !== OCR_FONT) {
    return height;
  }
  const top = TALL_GLYPH.test(line.text) ? TALL_TOP : SHORT_TOP;
  return height / (top + (DEEP_GLYPH.test(line.text) ? DESCENT : 0));
}
