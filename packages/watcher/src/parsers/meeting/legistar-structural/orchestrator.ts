import {
  buildMinutesFilesByDate,
  finalizeParsedMeeting,
  isTestMeeting,
  listedRecording,
  MeetingType,
  parseLegistarSourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import type { MinutesApprovalFile, ParsedMeeting } from "@councilalerts/civic-sources";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  PlatformKeyType,
} from "@councilalerts/shared";
import { mapBoundedConcurrency } from "../../../bounded-concurrency.js";
import {
  createRealCivicPlusAgendaCenterClient,
} from "../../../clients/civicplus-agendacenter/client.js";
import {
  laserficheEntryPartsReader,
  withLaserficheEntryParts,
} from "../../../clients/laserfiche-portal/entry-parts.js";
import {
  expandLaserficheFolderLinks,
  laserficheFolderReader,
} from "../../../clients/laserfiche-portal/folder-links.js";
import {
  filterMinutesMatters as filterLegistarMinutesMatters,
} from "../../../clients/legistar/attachments.js";
import { createRealLegistarClient } from "../../../clients/legistar/client.js";
import type { LegistarClient } from "../../../clients/legistar/client.js";
import { legistarMinutesApproval } from "../../../clients/legistar/minutes.js";
import {
  buildEventRecordingUrl as buildLegistarEventRecordingUrl,
} from "../../../clients/legistar/recording-url.js";
import type {
  LegistarEvent,
  LegistarEventItem,
  LegistarMatterAttachment,
} from "../../../clients/legistar/types.js";
import { NO_PRINTED_AGENDA } from "../../agenda-pdf/printed-notice.js";
import type { PrintedAgenda } from "../../agenda-pdf/printed-notice.js";
import type { ParserContext } from "../../registry.js";
import { listedRecordingUnheld } from "../../structural-meeting-parser-helpers.js";
import { bindHostedAgenda, type HostedAgenda } from "../hosted-agenda.js";
import {
  PlatformOmissionReason,
  type PlatformAdapter,
  type PlatformReading,
  type PlatformResolution,
} from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";
import { readLegistarAgenda } from "./agenda-outline.js";
import { detectCancelled, relistsListedEvent, sittingRows } from "./event-kinds.js";
import { eventsWithAnAgenda, hostedMeetingOf } from "./hosted-events.js";
import { printedMatterIds, readMatterDocuments } from "./matter-documents.js";
import {
  buildLegistarMeetingDraft,
  eventDateToIso,
  eventMinutesUrl,
  listingTypeEvidence,
  projectEventItemToAgendaItem,
  projectScheduledEventToMeeting,
  projectScheduleTierEventToMeeting,
  selectScheduledLegistarEvents,
  selectScheduleTierLegistarEvents,
  type LegistarEnrichedEvent,
} from "./project-meeting.js";

export {
  buildLegistarMeetingDraft,
  projectEventItemToAgendaItem,
  type LegistarEnrichedEvent,
};

const log = createStructuredLogger("watcher");

const WALK_CONCURRENCY = 6;

export function legistarUserAgent(siteOrigin: string | undefined = process.env["SITE_ORIGIN"]): string {
  const trimmed = siteOrigin?.trim() ?? "";
  if (trimmed === "") return "councilalerts-watcher/1.0";
  const host = new URL(trimmed).host;
  return `councilalerts-watcher/1.0 (${host})`;
}

interface ClientFactory {
  (legistarClient: string, ctx: ParserContext): LegistarClient;
}

const _defaultClientFactory: ClientFactory = (legistarClient, ctx) =>
  createRealLegistarClient(legistarClient, legistarUserAgent(), ctx.httpClient);

let _clientFactory: ClientFactory = _defaultClientFactory;

export function _setClientFactoryForTesting(fn: ClientFactory): void {
  _clientFactory = fn;
}

export function _resetClientFactoryForTesting(): void {
  _clientFactory = _defaultClientFactory;
}

interface LegistarPreparedEvent extends LegistarEnrichedEvent {
  readonly items: readonly LegistarEventItem[];
}

function memberOf(event: LegistarEvent): string {
  return knownPlatformKeyMember(PlatformKeyType.LegistarEventId, String(event.eventId));
}

function toShellEntry(event: LegistarEvent): LegistarPreparedEvent {
  return Object.freeze({
    ...event,
    inSiteMinutesFile: null,
    inSitePage: null,
    hostedItems: [],
    items: [],
  });
}

export const LEGISTAR_ADAPTER: PlatformAdapter<LegistarPreparedEvent> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseLegistarSourceConfig(sourceConfig);
    const client = _clientFactory(config.legistarClient, ctx);
    const isScheduleTier = ctx.ingestionTier === "schedule";

    const all = (await client.getEvents(config.legistarBodyIds)).filter(
      (e) => !isTestMeeting(e.comment ?? ""),
    );
    if (all.length > 0) {
      ctx.reportObservedListingKeys(new Set(all.map(memberOf)));
    }

    const hostedAgenda: HostedAgenda | null =
      isScheduleTier || config.agendaHost === null
        ? null
        : bindHostedAgenda(
          createRealCivicPlusAgendaCenterClient(
            config.agendaHost.baseUrl,
            config.jurisdiction,
            ctx.httpClient,
          ),
          config.agendaHost.categoryId,
        );
    const publishedEvents = isScheduleTier ? [] : await eventsWithAnAgenda(all, hostedAgenda);
    const heldRecordings: ReadonlyMap<string, string> =
      isScheduleTier || publishedEvents.length === 0
        ? new Map()
        : await ctx.getHeldRecordingUrls(config.jurisdiction, config.bodySlug);

    const meetingDates = new Set(all.map((e) => eventDateToIso(e.eventDate)));
    const readFolder = laserficheFolderReader(config.jurisdiction, ctx.httpClient, ctx.wafFiles);
    const entryParts = laserficheEntryPartsReader(
      config.jurisdiction,
      ctx.httpClient,
      ctx.wafFiles,
      ctx.getWholeRenderRefusals,
    );

    const observed = isScheduleTier ? all : publishedEvents;
    const dateOf = (e: LegistarEvent): string => eventDateToIso(e.eventDate);

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: isScheduleTier ? [] : publishedEvents.map(toShellEntry),
      observation: summarizeSourceObservation(observed, dateOf, (e) =>
        listedRecording(buildLegistarEventRecordingUrl(e.inSiteUrl, e.media), memberOf(e)),
      ),
      dateOf,
      membersOf: (e) => [memberOf(e)],
      reread: (e) =>
        listedRecordingUnheld(
          heldRecordings,
          memberOf(e),
          buildLegistarEventRecordingUrl(e.inSiteUrl, e.media),
        ),
      prepare: async (selection): Promise<PlatformResolution<LegistarPreparedEvent>> => {
        const attachmentsByMatterId = new Map<number, readonly LegistarMatterAttachment[]>();
        const matterPromises = new Map<number, Promise<readonly LegistarMatterAttachment[]>>();
        const getMatterDocs = (
          mid: number,
          source: "item" | "extra",
        ): Promise<readonly LegistarMatterAttachment[]> => {
          const existing = matterPromises.get(mid);
          if (existing !== undefined) return existing;
          const p = (
            source === "item"
              ? readMatterDocuments(client, mid, policy.attachment)
              : client.getMatterAttachments(mid)
          ).then((atts) => {
            attachmentsByMatterId.set(mid, atts);
            return atts;
          });
          matterPromises.set(mid, p);
          return p;
        };
        let minutesByDate: ReadonlyMap<string, readonly [MinutesApprovalFile, ...MinutesApprovalFile[]]> =
          new Map();

        const readPreparedEvent = async (event: LegistarPreparedEvent): Promise<PlatformReading> => {
          const { items } = event;
          const afterFinalize = async (meeting: ParsedMeeting): Promise<ParsedMeeting> => {
            const agendaItems = await expandLaserficheFolderLinks(meeting.agendaItems, readFolder);
            return withLaserficheEntryParts(finalizeParsedMeeting({ ...meeting, agendaItems }), entryParts);
          };
          const draftFor = (
            printed: PrintedAgenda,
            docsByMatterId: ReadonlyMap<number, readonly LegistarMatterAttachment[]>,
          ): PlatformReading =>
            buildLegistarMeetingDraft(
              event,
              items,
              docsByMatterId,
              minutesByDate,
              config.jurisdiction,
              config.bodySlug,
              printed,
              policy,
              afterFinalize,
            );

          const { notice, rows } = sittingRows(items);
          const printSource =
            readLegistarAgenda(rows).length > 0 || detectCancelled(event) || notice === MeetingType.Cancelled
              ? null
              : notice === null
                ? event.agendaFile ??
                  eventMinutesUrl(event, minutesByDate, policy.meetingType(listingTypeEvidence(event)))
                : eventMinutesUrl(event, minutesByDate, notice);
          if (printSource === null) {
            return draftFor(NO_PRINTED_AGENDA, attachmentsByMatterId);
          }
          const printed = await client.readAgenda(printSource);
          if (await relistsListedEvent(event, printed, all, client)) {
            log(
              "info",
              `legistar[${config.jurisdiction}]: event ${String(event.eventId)} lists no row and prints a blank agenda beside an event of its hour that lists rows; left out as a second listing`,
            );
            return {
              name: event.bodyName,
              date: dateOf(event),
              keys: [{ keyType: PlatformKeyType.LegistarEventId, keyValue: String(event.eventId) }],
              reason: PlatformOmissionReason.DuplicateListing,
            };
          }
          const docsByMatterId = new Map(attachmentsByMatterId);
          for (const matterId of printedMatterIds(printed)) {
            docsByMatterId.set(matterId, await getMatterDocs(matterId, "item"));
          }
          return draftFor(printed, docsByMatterId);
        };

        if (isScheduleTier) {
          const supplemental = selectScheduleTierLegistarEvents(all, ctx.scheduledHorizon).map((e) =>
            projectScheduleTierEventToMeeting(e, config.jurisdiction, config.bodySlug, policy.meetingType),
          );
          return { entries: [], read: readPreparedEvent, after: null, finish: null, supplemental };
        }

        const supplemental = selectScheduledLegistarEvents(
          all,
          publishedEvents,
          ctx.scheduledHorizon,
        ).map((e) =>
          projectScheduledEventToMeeting(e, config.jurisdiction, config.bodySlug, null, policy.meetingType),
        );

        if (selection.unseen.length === 0) {
          return { entries: [], read: readPreparedEvent, after: null, finish: null, supplemental };
        }

        const enriched = await mapBoundedConcurrency(selection.unseen, WALK_CONCURRENCY, async (e) => {
          const documents = await client.resolveEventDocuments(e);
          const hosted =
            documents.agendaFile === null && hostedAgenda !== null
              ? await hostedAgenda(hostedMeetingOf(e))
              : null;
          return Object.freeze({
            ...e,
            agendaFile: documents.agendaFile ?? hosted?.agendaUrl ?? null,
            inSiteMinutesFile: documents.inSiteMinutesFile,
            inSitePage: documents.page,
            hostedItems: hosted?.items ?? [],
          });
        });

        const prepared = await mapBoundedConcurrency(enriched, WALK_CONCURRENCY, async (e) =>
          Object.freeze({
            ...e,
            items: await client.getEventItems(e.eventId),
          }),
        );

        const itemMatterIds = new Set<number>();
        for (const e of prepared) {
          for (const it of e.items) {
            if (it.matterId !== null) itemMatterIds.add(it.matterId);
          }
        }

        await mapBoundedConcurrency(
          [...itemMatterIds],
          WALK_CONCURRENCY,
          (mid) => getMatterDocs(mid, "item"),
        );

        const minutesPattern = config.minutesMatterTitlePattern;
        if (minutesPattern !== null) {
          const sinceDate = prepared
            .filter((e) => e.minutesFile === null)
            .map((e) => eventDateToIso(e.eventDate))
            .sort()[0];
          if (sinceDate !== undefined) {
            const matters = await client.getMattersOfBodies(config.legistarBodyIds, sinceDate);
            const minutesMatters = filterLegistarMinutesMatters(matters, minutesPattern);
            const approvals = await mapBoundedConcurrency(
              minutesMatters,
              WALK_CONCURRENCY,
              async (m) =>
                legistarMinutesApproval({
                  title: m.title,
                  attachments: await getMatterDocs(m.matterId, "extra"),
                }),
            );
            minutesByDate = buildMinutesFilesByDate(approvals, meetingDates, null);
          }
        }

        return { entries: prepared, read: readPreparedEvent, after: null, finish: null, supplemental };
      },
    };
  },
};

export const parseLegistarStructural = buildPlatformParser(LEGISTAR_ADAPTER);
