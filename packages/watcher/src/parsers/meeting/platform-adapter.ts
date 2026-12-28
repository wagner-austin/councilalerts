import type {
  MeetingType,
  normalizeMeetingType,
  ParsedAttachment,
  ParsedMeeting,
  SourceObservation,
  UnfiledReason,
} from "@councilalerts/civic-sources";
import type { PlatformKey } from "@councilalerts/shared";
import type { ParserContext } from "../registry.js";

export type MeetingTypeEvidence = Parameters<typeof normalizeMeetingType>[0];

export enum PlatformOmissionReason {
  DuplicateListing = "duplicate_listing",
  NoPublishedMeeting = "no_published_meeting",
}

export interface PlatformOmission {
  readonly name: string;
  readonly date: string;
  readonly keys: readonly PlatformKey[];
  readonly reason: UnfiledReason | PlatformOmissionReason;
}

export type PlatformReading = MeetingDraft | PlatformOmission;

export interface RawPlatformFile {
  readonly url: string;
  readonly classificationUrl: string;
  readonly title: string;
  readonly pages: ParsedAttachment["pages"];
  readonly downloadAccess: ParsedAttachment["downloadAccess"];
}

export type ListedPlatformFile =
  | { readonly kind: "raw"; readonly file: RawPlatformFile }
  | { readonly kind: "parsed"; readonly file: ParsedAttachment };

export interface OmittedPlatformFile {
  readonly title: string;
  readonly url: string;
  readonly reason: "different_meeting";
}

export type ListedPlatformFiles =
  | { readonly kind: "read"; readonly files: readonly ListedPlatformFile[]; readonly omissions: readonly OmittedPlatformFile[] }
  | { readonly kind: "failed"; readonly sourceUrl: string | null; readonly reason: "source_document_list_unread" };

export interface MeetingDraft {
  readonly meeting: Omit<ParsedMeeting, "meetingType" | "contentDigest">;
  readonly typeEvidence: MeetingTypeEvidence;
  readonly listedFiles: ListedPlatformFiles;
  readonly afterFinalize: ((meeting: ParsedMeeting) => Promise<ParsedMeeting>) | null;
}

export interface PlatformPolicy {
  readonly meetingType: (evidence: MeetingTypeEvidence) => MeetingType;
  readonly attachment: (file: RawPlatformFile) => ParsedAttachment;
}

export interface PlatformSelection<T> {
  readonly known: ReadonlySet<string>;
  readonly floor: string | null;
  readonly sinceFloor: readonly T[];
  readonly unseen: readonly T[];
}

export interface PlatformFollowup<T> {
  readonly entries: readonly T[];
  readonly read: (entry: T) => Promise<PlatformReading>;
}

export interface PlatformResolution<T> {
  readonly entries: readonly T[];
  readonly read: (entry: T) => Promise<PlatformReading>;
  readonly after: ((resolved: readonly ParsedMeeting[]) => Promise<PlatformFollowup<T>>) | null;
  readonly supplemental: readonly ParsedMeeting[];
  readonly finish: ((meetings: readonly ParsedMeeting[]) => Promise<readonly ParsedMeeting[]>) | null;
}

export interface PlatformListing<T> {
  readonly jurisdiction: string;
  readonly bodySlug: string;
  readonly entries: readonly T[];
  readonly observation: SourceObservation;
  readonly dateOf: (entry: T) => string;
  readonly membersOf: (entry: T) => readonly string[];
  readonly reread: (entry: T) => boolean;
  readonly prepare: (selection: PlatformSelection<T>) => Promise<PlatformResolution<T>>;
}

export interface PlatformAdapter<T> {
  readonly open: (
    sourceConfig: Record<string, unknown>,
    ctx: ParserContext,
    policy: PlatformPolicy,
  ) => Promise<PlatformListing<T>>;
}
