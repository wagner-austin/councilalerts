export function encodeWatcherSeenInsert(seen: {
  readonly watcherId: number;
  readonly itemKey: string;
  readonly itemTitle: string;
  readonly meetingId: number | null;
}): readonly unknown[] {
  return [seen.watcherId, seen.itemKey, seen.itemTitle, seen.meetingId];
}
