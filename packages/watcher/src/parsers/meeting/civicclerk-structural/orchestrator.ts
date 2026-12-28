import {
  buildCivicClerkPortalBase,
  isTestMeeting,
  listedRecording,
  parseCivicClerkSourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import type { ParsedMeeting } from "@councilalerts/civic-sources";
import { knownPlatformKeyMember, PlatformKeyType } from "@councilalerts/shared";
import { isBeforeArchiveFloor } from "../../archive-floor.js";
import { listedRecordingUnheld } from "../../structural-meeting-parser-helpers.js";
import { createRealCivicClerkClient } from "../../../clients/civicclerk/client.js";
import type { CivicClerkClient } from "../../../clients/civicclerk/client.js";
import type { CivicClerkEvent } from "../../../clients/civicclerk/decode.js";
import type { CivicClerkAgenda } from "../../../clients/civicclerk/items.js";
import type { AgendaCenterPublication } from "../../../clients/civicplus-agendacenter/outline.js";
import {
  PlatformOmissionReason,
  type PlatformAdapter,
  type PlatformPolicy,
  type PlatformReading,
  type PlatformResolution,
} from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";

import {
  eventDate,
  eventName,
  eventStartMinutes,
  isBareListingEvent,
  listsMinutes,
  relistsPublishedMeeting,
} from "./listing.js";
import {
  agendaHostReader,
  buildCivicClerkMeetingDraft,
  NO_TREE,
  projectScheduledCivicClerkEventToMeeting,
  readEventItems,
  type AgendaHostReader,
} from "./project-meeting.js";

function memberOf(event: CivicClerkEvent): string {
  return knownPlatformKeyMember(PlatformKeyType.CivicClerkEventId, String(event.id));
}

interface FilteredEvents {
  readonly events: readonly CivicClerkEvent[];
  readonly droppedBare: readonly CivicClerkEvent[];
  readonly prefetchedTrees: ReadonlyMap<number, CivicClerkAgenda>;
  readonly prefetchedHosted: ReadonlyMap<number, AgendaCenterPublication>;
}

async function filterPublishedEvents(
  candidates: readonly CivicClerkEvent[],
  client: CivicClerkClient,
  host: AgendaHostReader | null,
  archiveFloorDate: string | null,
  resolveType: PlatformPolicy["meetingType"],
): Promise<FilteredEvents> {
  const kept: CivicClerkEvent[] = [];
  const droppedBare: CivicClerkEvent[] = [];
  const prefetchedTrees = new Map<number, CivicClerkAgenda>();
  const prefetchedHosted = new Map<number, AgendaCenterPublication>();
  for (const event of candidates) {
    if (!isBareListingEvent(event, resolveType) || isBeforeArchiveFloor(eventDate(event), archiveFloorDate)) {
      kept.push(event);
      continue;
    }
    let tree = NO_TREE;
    if (event.agendaId > 0) {
      tree = await client.fetchAgendaItems(event.agendaId, { agendaFileId: null, packetFileId: null });
    }
    if (tree.items.length > 0) {
      prefetchedTrees.set(event.id, tree);
      kept.push(event);
      continue;
    }
    if (host !== null) {
      const hosted = await host.agenda({
        date: eventDate(event),
        startMinutes: eventStartMinutes(event),
        meetingType: resolveType({
          name: eventName(event),
          declared: null,
          cancelled: false,
          printedNotice: null,
          comment: null,
          fileSuffix: null,
          bodyLabel: null,
          bodyName: null,
        }),
      });
      if (hosted !== null) {
        prefetchedTrees.set(event.id, tree);
        prefetchedHosted.set(event.id, hosted);
        kept.push(event);
        continue;
      }
    }
    droppedBare.push(event);
  }
  return { events: kept, droppedBare, prefetchedTrees, prefetchedHosted };
}

export const CIVICCLERK_ADAPTER: PlatformAdapter<CivicClerkEvent> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseCivicClerkSourceConfig(sourceConfig);
    const client = createRealCivicClerkClient(
      config.baseUrl,
      buildCivicClerkPortalBase(config.civicclerkTenant),
      config.jurisdiction,
      config.civicclerkTenant,
      ctx.httpClient,
      policy.attachment,
    );
    const host = agendaHostReader(config, ctx);

    const listed = await client.fetchEvents(config.civicclerkCategoryId);
    if (listed.length > 0) {
      ctx.reportObservedListingKeys(new Set(listed.map(memberOf)));
    }
    const candidates = listed.filter(
      (event) => !relistsPublishedMeeting(event, listed, policy.meetingType) && !isTestMeeting(event.eventName),
    );
    const { events, droppedBare, prefetchedTrees, prefetchedHosted } = await filterPublishedEvents(
      candidates,
      client,
      host,
      ctx.archiveFloorDate,
      policy.meetingType,
    );
    const horizon = ctx.scheduledHorizon;
    const scheduledMeetings: readonly ParsedMeeting[] =
      horizon === null
        ? []
        : droppedBare
          .filter((event) => {
            const d = eventDate(event);
            return d >= horizon.today && d <= horizon.through;
          })
          .map((event) => projectScheduledCivicClerkEventToMeeting(event, config, policy.meetingType));

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: events,
      observation: summarizeSourceObservation(events, eventDate, (event) =>
        listedRecording(client.listedRecording(event), memberOf(event)),
      ),
      dateOf: eventDate,
      membersOf: (event) => [memberOf(event)],
      reread: () => false,
      prepare: async (selection): Promise<PlatformResolution<CivicClerkEvent>> => {
        const knownWithMinutes = selection.sinceFloor.filter(
          (event) => selection.known.has(memberOf(event)) && listsMinutes(event),
        );
        const minutesDue = new Set<number>();
        if (knownWithMinutes.length > 0) {
          const awaiting = await ctx.getPlatformKeysAwaitingMinutes(config.jurisdiction, config.bodySlug);
          for (const event of knownWithMinutes) {
            if (awaiting.has(memberOf(event))) minutesDue.add(event.id);
          }
        }
        const knownWithRecording = selection.sinceFloor.filter(
          (event) => selection.known.has(memberOf(event)) && client.listedRecording(event) !== null,
        );
        const recordingsDue = new Set<number>();
        if (knownWithRecording.length > 0) {
          const heldRecordings = await ctx.getHeldRecordingUrls(config.jurisdiction, config.bodySlug);
          for (const event of knownWithRecording) {
            const member = memberOf(event);
            const direct = event.externalMediaUrl ?? event.hostedMediaUrl;
            const needsRecording =
              direct !== null ? listedRecordingUnheld(heldRecordings, member, direct) : !heldRecordings.has(member);
            if (needsRecording) recordingsDue.add(event.id);
          }
        }
        const entries = selection.sinceFloor.filter(
          (event) => !selection.known.has(memberOf(event)) || minutesDue.has(event.id) || recordingsDue.has(event.id),
        );
        return {
          entries,
          after: null,
          finish: null,
          supplemental: scheduledMeetings,
          read: async (event): Promise<PlatformReading> => {
            const read = await readEventItems(
              event,
              client,
              config,
              host,
              events,
              prefetchedTrees,
              prefetchedHosted,
              policy.meetingType,
            );
            if (read === null) {
              return {
                name: eventName(event),
                date: eventDate(event),
                keys: [{ keyType: PlatformKeyType.CivicClerkEventId, keyValue: String(event.id) }],
                reason: PlatformOmissionReason.DuplicateListing,
              };
            }
            return buildCivicClerkMeetingDraft(event, read, config, client, await client.fetchRecordingUrl(event));
          },
        };
      },
    };
  },
};

export const parseCivicClerkStructural = buildPlatformParser(CIVICCLERK_ADAPTER);
