import { formatErrorChain, isUpstreamContentTerminal } from "@councilalerts/shared";

export interface JobStatusReader<Response> {

  readonly getJobStatus: (
    params: { readonly jobId: string; readonly tenantId: string },
  ) => Promise<Response | undefined>;
}

export type JobStatusRead<Response> =
  | { readonly ok: true; readonly job: Response }
  | { readonly ok: false; readonly terminal: boolean; readonly error: string };

export async function readJobStatus<Response>(
  jobId: string,
  tenantId: string,
  client: JobStatusReader<Response>,
): Promise<JobStatusRead<Response>> {
  return await client.getJobStatus({ jobId, tenantId }).then(
    (job): JobStatusRead<Response> =>
      job === undefined
        ? { ok: false, terminal: true, error: `getJobStatus(${jobId}) returned 404 — job row missing` }
        : { ok: true, job },
    (reason: unknown): JobStatusRead<Response> => ({
      ok: false,
      terminal: isUpstreamContentTerminal(reason),
      error: `getJobStatus(${jobId}) failed: ${formatErrorChain(reason)}`,
    }),
  );
}
