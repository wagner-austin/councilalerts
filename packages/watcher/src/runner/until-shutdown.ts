export const INTERRUPTED: unique symbol = Symbol("interrupted by shutdown");

export async function untilShutdown<T>(
  work: Promise<T>,
  shutdown: AbortSignal | undefined,
): Promise<T | typeof INTERRUPTED> {
  if (shutdown === undefined) {
    return await work;
  }

  const listeners: (() => void)[] = [];
  const aborted = new Promise<typeof INTERRUPTED>((resolve): void => {
    const onAbort = (): void => {
      resolve(INTERRUPTED);
    };
    listeners.push(onAbort);
    shutdown.addEventListener("abort", onAbort, { once: true });
    if (shutdown.aborted) onAbort();
  });
  return await Promise.race([work, aborted]).finally((): void => {
    for (const listener of listeners) {
      shutdown.removeEventListener("abort", listener);
    }
  });
}
