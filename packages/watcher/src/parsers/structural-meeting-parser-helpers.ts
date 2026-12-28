import { playsSameRecording } from "../clients/granicus/media-player-parse.js";

export function listedRecordingUnheld(
  held: ReadonlyMap<string, string>,
  member: string,
  listed: string | null,
): boolean {
  if (listed === null || listed === "") return false;
  const holding = held.get(member);
  return holding === undefined || !playsSameRecording(holding, listed);
}
