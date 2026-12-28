export function provesPageAbsent(status: number): boolean {
  return status === 404 || status === 410;
}
