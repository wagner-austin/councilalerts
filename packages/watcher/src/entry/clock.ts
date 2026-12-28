import type {
  ActionClock,
} from "../actions/types/index.js";

export function buildProductionClock(): ActionClock {
  return {
    nowMs: (): number => Date.now(),
    sleep: (ms: number): Promise<void> =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }),
  };
}
