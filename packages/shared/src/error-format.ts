export function formatErrorChain(err: unknown): string {
  if (!(err instanceof Error)) {
    return String(err);
  }
  const seen = new Set<Error>();
  const messages: string[] = [];
  let current: Error | undefined = err;
  while (current !== undefined && !seen.has(current)) {
    seen.add(current);
    messages.push(current.message);
    const next: unknown = current.cause;
    current = next instanceof Error ? next : undefined;
  }

  return messages.reduceRight((below, message) =>
    message.endsWith(below) ? message : `${message}: ${below}`,
  );
}
