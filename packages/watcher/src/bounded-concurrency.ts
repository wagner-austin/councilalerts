export async function mapBoundedConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<readonly R[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError(
      `mapBoundedConcurrency: concurrency must be a positive integer, got ${String(concurrency)}`,
    );
  }
  if (items.length === 0) {
    return Object.freeze([]);
  }

  const results = new Array<R>(items.length);
  const iter = items.entries();
  let failed = false;

  async function worker(): Promise<void> {
    let next = iter.next();
    while (!failed && !next.done) {
      const [index, item] = next.value;
      try {
        results[index] = await fn(item, index);
      } catch (err: unknown) {
        failed = true;
        throw err;
      }
      next = iter.next();
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  const workers: Promise<void>[] = [];
  for (let i = 0; i < workerCount; i += 1) {
    workers.push(worker());
  }
  await Promise.all(workers);
  return Object.freeze(results);
}
