interface RowsOnly {
  readonly rows: readonly Record<string, unknown>[];
}

export function requireReturnedRow(
  result: RowsOnly,
  context: string,
): Record<string, unknown> {
  const [row] = result.rows;
  if (row === undefined) {
    throw new Error(`${context}: RETURNING projection returned no row`);
  }
  return row;
}
