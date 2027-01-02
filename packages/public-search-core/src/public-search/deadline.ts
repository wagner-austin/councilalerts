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
      const signal = AbortSignal.timeout(Math.max(0, leftMs()));
      const alarm = new Promise<never>((_resolve, reject) => {
        signal.addEventListener(
          "abort",
          () => {
            reject(new PublicSearchTimeoutError(budgetMs));
          },
          { once: true },
        );
      });
      return Promise.race([op, alarm]);
    },
  };
}
