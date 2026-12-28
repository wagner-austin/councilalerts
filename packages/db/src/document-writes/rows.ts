export function _requireFirstRow(
  row: Readonly<Record<string, unknown>> | undefined,
  op: string,
): Readonly<Record<string, unknown>> {
  if (row === undefined) {
    throw new Error(`${op}: query returned no row`);
  }
  return row;
}
