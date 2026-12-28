export function isBeforeArchiveFloor(date: string, floor: string | null): boolean {
  return floor !== null && date < floor;
}
