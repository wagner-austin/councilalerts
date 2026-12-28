export function decodeNullableDateColumn(
  value: unknown,
  fieldName: string,
): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error(`${fieldName} is not a valid date`);
    }
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "string") {

    const parsed = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(
        `${fieldName} is not a valid YYYY-MM-DD string: ${value}`,
      );
    }
    return parsed.toISOString().slice(0, 10);
  }
  throw new Error(
    `${fieldName} must be Date|string|null, got ${typeof value}`,
  );
}
