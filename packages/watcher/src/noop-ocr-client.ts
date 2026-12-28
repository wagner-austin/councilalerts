import type { OcrClient, OcrPageWords } from "@councilalerts/civic-sources";

export interface NoopOcrLogger {
  readonly info: (message: string) => void;
}

const DEFAULT_NOTICE =
  "EXTRACT_OCR_URL is unset: OCR for scanned agenda PDFs is skipped.";

export function createNoopOcrClient(logger: NoopOcrLogger): OcrClient {
  let noticeLogged = false;
  return {
    readPdfWords: async (): Promise<ReadonlyMap<number, OcrPageWords>> => {
      if (!noticeLogged) {
        noticeLogged = true;
        logger.info(DEFAULT_NOTICE);
      }
      return new Map();
    },
  };
}
