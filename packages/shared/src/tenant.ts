import { AsyncLocalStorage } from "node:async_hooks";

interface TenantStore {
  readonly tenantId: string | undefined;
}

const tenantStorage = new AsyncLocalStorage<TenantStore>();

export function setCurrentTenantId(tenantId: string | undefined): void {
  tenantStorage.enterWith({ tenantId });
}

export function getCurrentTenantId(): string {
  const tenantId = tenantStorage.getStore()?.tenantId;
  if (tenantId === undefined) {
    throw new Error("No tenant context installed");
  }
  return tenantId;
}

export function runWithTenantAsync<T>(
  tenantId: string | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  if (tenantId === undefined) {
    return fn();
  }
  return tenantStorage.run({ tenantId }, fn);
}

export const STEALTH_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";
