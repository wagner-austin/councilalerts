import { GATEWAY_FAILURE_STATUSES } from "@councilalerts/shared";

const LEGISTAR_FILE_HOST = "legistar1.com";

const MISSED_FILE_STATUS = 404;

const LEGISTAR_DOMAIN = "legistar.com";

const LEGISTAR_TRANSIENT_STATUSES: ReadonlySet<number> = new Set([403, 429]);

function isHostInDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

export function agencySendsAgainOn(url: string, status: number): boolean {
  if (GATEWAY_FAILURE_STATUSES.has(status)) {
    return true;
  }
  const host = new URL(url).hostname;
  if (status === MISSED_FILE_STATUS && isHostInDomain(host, LEGISTAR_FILE_HOST)) {
    return true;
  }
  return LEGISTAR_TRANSIENT_STATUSES.has(status) && isHostInDomain(host, LEGISTAR_DOMAIN);
}
