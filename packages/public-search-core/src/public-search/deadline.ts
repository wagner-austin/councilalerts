import { PublicSearchTimeoutError } from "./timeout.js";

export interface PublicSearchDeadline {
  readonly budgetMs: number;
  readonly remainingMs: () => number;
  readonly statementTimeoutMs: () => number;
  readonly within: <T>(op: Promise<T>) => Promise<T>;
}

export function startPublicSearchDeadline(budgetMs: number): PublicSearchDeadline {
  const startedMs = performance.now();
  const leftMs = (): number => Math.floor(budgetMs - (performance.now() - startedMs));
  return {
    budgetMs,
    remainingMs: (): number => {
      const left = leftMs();
      if (left < 1) {
        throw new PublicSearchTimeoutError(budgetMs);
      }
      return left;
    },
    statementTimeoutMs: (): number => Math.max(1, leftMs()),
    within: async <T>(op: Promise<T>): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const alarm = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new PublicSearchTimeoutError(budgetMs));
        }, Math.max(0, leftMs()));
      });
      try {
        return await Promise.race([op, alarm]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
