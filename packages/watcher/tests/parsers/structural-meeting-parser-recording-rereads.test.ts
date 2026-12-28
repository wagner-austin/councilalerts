import { describe, expect, it } from "vitest";
import { knownPlatformKeyMember, PlatformKeyType } from "@councilalerts/shared";
import { SeededRandom } from "@councilalerts/shared";
import { listedRecordingUnheld } from "../../src/parsers/structural-meeting-parser-helpers.js";

const VIDEO_3 = "https://fullerton.legistar.com/Video.aspx?Mode=Granicus&ID1=1850&Mode2=Video";
const GRANICUS_3 = "https://fullerton.granicus.com/MediaPlayer.php?view_id=2&clip_id=1850";
const GRANICUS_1849 = "https://fullerton.granicus.com/player/clip/1849?view_id=2";

function member(id: number): string {
  return knownPlatformKeyMember(PlatformKeyType.LegistarEventId, String(id));
}

interface Recording {
  readonly clip: { readonly tenant: string; readonly clipId: string } | null;
  readonly url: string;
}

const SPELLINGS: readonly ((tenant: string, clipId: string) => string)[] = [
  (tenant: string, clipId: string): string => `https://${tenant}.legistar.com/Video.aspx?Mode=Granicus&ID1=${clipId}&Mode2=Video`,
  (tenant: string, clipId: string): string => `https://${tenant}.granicus.com/player/clip/${clipId}?view_id=2`,
  (tenant: string, clipId: string): string => `https://${tenant}.granicus.com/MediaPlayer.php?view_id=2&clip_id=${clipId}`,
];

const OFF_GRANICUS: readonly string[] = [
  "https://www.youtube.com/watch?v=aBcD1234",
  "https://www.youtube.com/watch?v=eFgH5678",
];

function recording(next: (bound: number) => number): Recording {
  if (next(4) === 0) return { clip: null, url: OFF_GRANICUS[next(OFF_GRANICUS.length)] ?? "" };
  const tenant = ["fullerton", "huntingtonbeach"][next(2)] ?? "";
  const clipId = String(1848 + next(3));
  const spell = SPELLINGS[next(SPELLINGS.length)] ?? ((): string => "");
  return { clip: { tenant, clipId }, url: spell(tenant, clipId) };
}

function samePlayback(a: Recording, b: Recording): boolean {
  if (a.clip === null || b.clip === null) return a.clip === null && b.clip === null && a.url === b.url;
  return a.clip.tenant === b.clip.tenant && a.clip.clipId === b.clip.clipId;
}

describe("listedRecordingUnheld", () => {
  it("is false for a meeting holding what the listing plays in any spelling and true otherwise, over seeded inputs", () => {
    const random = new SeededRandom(48_045_676);
    const next = (bound: number): number => random.int(0, bound - 1);
    for (let run = 0; run < 400; run += 1) {
      const id = next(50);
      const heldRecording = recording(next);
      const listedRecording = recording(next);
      const holds = next(2) === 1;
      const held = new Map(holds ? [[member(id), heldRecording.url]] : []);
      expect(listedRecordingUnheld(new Map([[member(id), listedRecording.url]]), member(id), listedRecording.url)).toBe(
        false,
      );
      expect(listedRecordingUnheld(held, member(id), listedRecording.url)).toBe(
        !holds || !samePlayback(heldRecording, listedRecording),
      );
      expect(listedRecordingUnheld(held, member(id), null)).toBe(false);
      expect(listedRecordingUnheld(held, member(id), "")).toBe(false);
      expect(
        listedRecordingUnheld(new Map([[member(id + 50), listedRecording.url]]), member(id), listedRecording.url),
      ).toBe(true);
    }
  });

  it("reads again a meeting holding another clip, another tenant's clip of the same id, or another recording off Granicus", () => {
    const listed = VIDEO_3;
    const cases: readonly (readonly [string, boolean])[] = [
      [GRANICUS_3, false],
      ["https://fullerton.granicus.com/player/clip/1850?view_id=2", false],
      [GRANICUS_1849, true],
      ["https://huntingtonbeach.granicus.com/MediaPlayer.php?view_id=13&clip_id=1850", true],
      ["https://huntingtonbeach.legistar.com/Video.aspx?Mode=Granicus&ID1=1850&Mode2=Video", true],
      ["https://www.youtube.com/watch?v=aBcD1234", true],
    ];
    for (const [held, unheld] of cases) {
      expect(listedRecordingUnheld(new Map([[member(1), held]]), member(1), listed)).toBe(unheld);
    }
    const offGranicus = "https://www.youtube.com/watch?v=aBcD1234";
    expect(listedRecordingUnheld(new Map([[member(1), offGranicus]]), member(1), offGranicus)).toBe(false);
    expect(listedRecordingUnheld(new Map([[member(1), `${offGranicus}&t=1`]]), member(1), offGranicus)).toBe(true);
  });
});
