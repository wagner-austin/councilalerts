import { decodeOcrPageWords, encodeOcrPageWords, type OcrPageWords } from "@councilalerts/civic-sources";
import { requireNumber } from "@councilalerts/shared";

import type { DbClient } from "./_test_hooks.js";

export async function readOcrPageWords(
  client: DbClient,
  tenantId: string,
  pdfSha256: string,
  pageIndexes: readonly number[],
): Promise<ReadonlyMap<number, OcrPageWords>> {
  const result = await client.query(
    `SELECT page_index, rotation, words
       FROM ocr_page_words
      WHERE tenant_id = $1::uuid
        AND pdf_sha256 = $2::text
        AND page_index = ANY($3::int[])`,
    [tenantId, pdfSha256, [...pageIndexes]],
  );
  const pages = new Map<number, OcrPageWords>();
  for (const row of result.rows) {
    const index = requireNumber(row["page_index"], "ocr_page_words.page_index");
    pages.set(
      index,
      decodeOcrPageWords(
        { rotation: row["rotation"], words: row["words"] },
        `ocr_page_words ${pdfSha256} page ${String(index)}`,
      ),
    );
  }
  return pages;
}

export async function recordOcrPageWords(
  client: DbClient,
  tenantId: string,
  pdfSha256: string,
  pages: ReadonlyMap<number, OcrPageWords>,
): Promise<number> {
  const entries = [...pages];
  const encoded = entries.map(([, page]) => encodeOcrPageWords(page));
  const result = await client.query(
    `INSERT INTO ocr_page_words (tenant_id, pdf_sha256, page_index, rotation, words)
     SELECT $1::uuid, $2::text, page.page_index, page.rotation, page.words::jsonb
       FROM unnest($3::int[], $4::int[], $5::text[]) AS page(page_index, rotation, words)
     ON CONFLICT (tenant_id, pdf_sha256, page_index) DO NOTHING`,
    [
      tenantId,
      pdfSha256,
      entries.map(([index]) => index),
      encoded.map((page) => page.rotation),
      encoded.map((page) => JSON.stringify(page.words)),
    ],
  );
  return requireNumber(result.rowCount, "ocr_page_words insert rowCount");
}
