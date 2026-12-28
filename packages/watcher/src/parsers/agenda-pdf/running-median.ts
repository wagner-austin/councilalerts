import { requireIndex } from "@councilalerts/shared";

export interface RunningMedian {

  add(value: number): void;

  median(): number;
}

interface Before {
  (a: number, b: number): boolean;
}

const greater: Before = (a, b) => a > b;
const less: Before = (a, b) => a < b;

function swap(heap: number[], i: number, j: number): void {
  const at = requireIndex(heap, i, "a heap slot");
  heap[i] = requireIndex(heap, j, "a heap slot");
  heap[j] = at;
}

function heapPush(heap: number[], value: number, before: Before): void {
  heap.push(value);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (!before(requireIndex(heap, i, "a heap slot"), requireIndex(heap, parent, "a heap slot"))) {
      return;
    }
    swap(heap, i, parent);
    i = parent;
  }
}

function heapPop(heap: number[], before: Before): number {
  const root = requireIndex(heap, 0, "a heap's root");
  swap(heap, 0, heap.length - 1);
  heap.pop();
  let i = 0;
  for (;;) {
    const left = 2 * i + 1;
    const right = left + 1;
    let best = i;
    if (left < heap.length && before(requireIndex(heap, left, "a heap slot"), requireIndex(heap, best, "a heap slot"))) {
      best = left;
    }
    if (right < heap.length && before(requireIndex(heap, right, "a heap slot"), requireIndex(heap, best, "a heap slot"))) {
      best = right;
    }
    if (best === i) {
      return root;
    }
    swap(heap, i, best);
    i = best;
  }
}

export function createRunningMedian(): RunningMedian {
  const lower: number[] = [];
  const upper: number[] = [];
  return {
    add(value: number): void {
      if (lower.length === 0 || value <= requireIndex(lower, 0, "the lower half's root")) {
        heapPush(lower, value, greater);
      } else {
        heapPush(upper, value, less);
      }
      if (lower.length > upper.length + 1) {
        heapPush(upper, heapPop(lower, greater), less);
      } else if (upper.length > lower.length) {
        heapPush(lower, heapPop(upper, less), greater);
      }
    },
    median: (): number => requireIndex(lower, 0, "a running median's numbers"),
  };
}
