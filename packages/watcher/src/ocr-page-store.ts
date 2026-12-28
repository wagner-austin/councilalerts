import { readOcrPageWords, recordOcrPageWords, withTenantTransaction } from "@councilalerts/db";
import type { DbPool } from "@councilalerts/db";
import { getCurrentTenantId } from "@councilalerts/shared";
import type { OcrPageWords } from "@councilalerts/civic-sources";
import type { OcrPageStore } from "./clients/stored-ocr.js";

export function createPgOcrPageStore(pool: DbPool): OcrPageStore {
  return {
    async read(pdfSha256, pageIndexes): Promise<ReadonlyMap<number, OcrPageWords>> {
      const tenantId = getCurrentTenantId();
      const read = await withTenantTransaction(pool, tenantId, (client) =>
        readOcrPageWords(client, tenantId, pdfSha256, pageIndexes),
      );
      if (!read.ok) {
        throw new Error(`OCR_PAGE_STORE_READ_FAILED: the stored pages of PDF ${pdfSha256} could not be read: ${read.error}`);
      }
      return read.value;
    },
    async record(pdfSha256, pages): Promise<void> {
      const tenantId = getCurrentTenantId();
      const recorded = await withTenantTransaction(pool, tenantId, (client) =>
        recordOcrPageWords(client, tenantId, pdfSha256, pages),
      );
      if (!recorded.ok) {
        throw new Error(`OCR_PAGE_STORE_RECORD_FAILED: the pages read of PDF ${pdfSha256} could not be recorded: ${recorded.error}`);
      }
    },
  };
}
