import { HttpStatusError } from "@councilalerts/shared";

import type { ExtractClient } from "@councilalerts/civic-sources";

const FILE_ATTEMPTS = 3;

const REFUSED_FILE_WAIT_MS = 15_000;

function fetchOnce(files: Pick<ExtractClient, "fetchWafFile">, url: string): Promise<Uint8Array | HttpStatusError> {
  return files.fetchWafFile(url).catch((err: unknown) => {
    if (err instanceof HttpStatusError && err.status >= 500) {
      return err;
    }
    throw err;
  });
}

export async function readWafFile(
  files: Pick<ExtractClient, "fetchWafFile">,
  url: string,
  sleep: (ms: number) => Promise<void>,
  refusalOf: (bytes: Uint8Array) => string | null,
): Promise<Uint8Array> {
  const refusals: string[] = [];
  for (let attempt = 1; attempt <= FILE_ATTEMPTS; attempt += 1) {
    if (attempt > 1) {
      await sleep(REFUSED_FILE_WAIT_MS * (attempt - 1));
    }
    const fetched = await fetchOnce(files, url);
    if (fetched instanceof HttpStatusError) {
      refusals.push(fetched.message);
    } else {
      const refusal = refusalOf(fetched);
      if (refusal === null) {
        return fetched;
      }
      refusals.push(refusal);
    }
  }
  throw new Error(`WAF_FILE_REFUSED: ${url} was refused ${String(FILE_ATTEMPTS)} times: ${refusals.join("; ")}`);
}
