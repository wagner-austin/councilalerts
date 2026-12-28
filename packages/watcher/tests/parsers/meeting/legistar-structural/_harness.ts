import {
  afterEach,
} from "vitest";
import { NO_PRINTED_AGENDA } from "../../../../src/parsers/agenda-pdf/printed-notice.js";
import { MeetingPlatform } from "@councilalerts/shared";
import type { PrintedAgenda } from "../../../../src/parsers/agenda-pdf/printed-notice.js";
import type {
  LegistarEvent,
  LegistarEventDocuments,
  LegistarEventItem,
  LegistarInSitePage,
  LegistarMatter,
  LegistarMatterAttachment,
} from "../../../../src/clients/legistar/types.js";
import type { LegistarClient } from "../../../../src/clients/legistar/client.js";
import {
  _resetClientFactoryForTesting,
  type LegistarEnrichedEvent,
} from "../../../../src/parsers/meeting/legistar-structural/orchestrator.js";

export const SOURCE_CONFIG = Object.freeze({
  legistarClient: "ocsd",
  legistarBodyIds: [138],
  jurisdiction: "oc-san",
  bodySlug: "board",
  minutesMatterTitlePattern: "^ *APPROVAL OF MINUTES *$",
});

export function event(
  eventId: number,
  date: string,
  overrides: Partial<LegistarEnrichedEvent> = {},
): LegistarEnrichedEvent {
  return Object.freeze({
    eventId,
    bodyId: 138,
    bodyName: "BOARD OF DIRECTORS",
    eventDate: `${date}T00:00:00`,
    eventTime: "6:00 PM",
    eventLocation: null,
    agendaFile: `https://ocsd.legistar1.com/ocsd/meetings/x/${String(eventId)}_Agenda.pdf`,
    minutesFile: null,
    media: null,
    inSiteUrl: `https://ocsd.legistar.com/MeetingDetail.aspx?LEGID=${String(eventId)}`,
    comment: null,
    agendaStatusName: "Final",
    agendaLastPublishedUtc: `${date}T12:00:00`,
    inSiteMinutesFile: null,
    inSitePage: null,
    hostedItems: [],
    ...overrides,
  });
}

export function attachment(
  attachmentId: number,
  name: string,
  hyperlink: string,
): LegistarMatterAttachment {
  return Object.freeze({
    attachmentId,
    name,
    hyperlink,
    isHyperlink: false,
  });
}

export function matter(
  matterId: number,
  title: string | null,
  introDate: string,
): LegistarMatter {
  return Object.freeze({
    matterId,
    bodyId: 138,
    file: `2025-${String(matterId)}`,
    title,
    typeName: "Consent",
    introDate: `${introDate}T00:00:00`,
  });
}

export interface FakeLegistarClient extends LegistarClient {
  readonly _calls: {
    readonly events: number;
    readonly matters: number;
    readonly matterSinceDates: readonly (string | undefined)[];
    readonly attachmentsByMatterId: ReadonlyMap<number, number>;
    readonly reportsByMatterId: ReadonlyMap<number, number>;
    readonly itemsByEventId: ReadonlyMap<number, number>;
    readonly resolveByEventId: ReadonlyMap<number, number>;

    readonly agendasRead: readonly string[];

    readonly bodiesRead: readonly string[];
  };
}

export interface FakeOptions {
  readonly events: readonly LegistarEvent[];
  readonly matters: readonly LegistarMatter[];
  readonly attachmentsByMatterId: ReadonlyMap<number, readonly LegistarMatterAttachment[]>;
  readonly itemsByEventId?: ReadonlyMap<number, readonly LegistarEventItem[]>;

  readonly inSiteAgendaByEventId?: ReadonlyMap<number, string | null>;

  readonly inSiteMinutesByEventId?: ReadonlyMap<number, string>;

  readonly inSitePageByEventId?: ReadonlyMap<number, LegistarInSitePage>;

  readonly reportsByMatterId?: ReadonlyMap<number, LegistarMatterAttachment>;

  readonly printedByAgendaFile?: ReadonlyMap<string, PrintedAgenda>;
}

export const EMPTY_IN_SITE_PAGE: LegistarInSitePage = Object.freeze({ meetingFiles: [], itemFileNumbers: [] });

export function makeFakeClient(opts: FakeOptions): FakeLegistarClient {
  let eventsCalls = 0;
  let mattersCalls = 0;
  const matterSinceDates: (string | undefined)[] = [];
  const attachmentsCalls = new Map<number, number>();
  const reportCalls = new Map<number, number>();
  const itemsCalls = new Map<number, number>();
  const resolveCalls = new Map<number, number>();
  const agendasRead: string[] = [];
  const bodiesRead: string[] = [];
  const client: LegistarClient = {
    platform: MeetingPlatform.Legistar,
    city: "ocsd",
    getEvents: async (bodyIds: readonly number[]): Promise<readonly LegistarEvent[]> => {
      eventsCalls++;
      bodiesRead.push(`events ${bodyIds.join(",")}`);
      return opts.events;
    },
    getEventItems: async (
      eventId: number,
    ): Promise<readonly LegistarEventItem[]> => {
      itemsCalls.set(eventId, (itemsCalls.get(eventId) ?? 0) + 1);
      return opts.itemsByEventId?.get(eventId) ?? [];
    },
    getMattersOfBodies: async (
      bodyIds: readonly number[],
      sinceDate?: string,
    ): Promise<readonly LegistarMatter[]> => {
      mattersCalls++;
      matterSinceDates.push(sinceDate);
      bodiesRead.push(`matters ${bodyIds.join(",")}`);
      return opts.matters;
    },
    getMatterAttachments: async (
      matterId: number,
    ): Promise<readonly LegistarMatterAttachment[]> => {
      attachmentsCalls.set(
        matterId,
        (attachmentsCalls.get(matterId) ?? 0) + 1,
      );
      return opts.attachmentsByMatterId.get(matterId) ?? [];
    },
    getMatterReport: async (matterId: number): Promise<LegistarMatterAttachment | null> => {
      reportCalls.set(matterId, (reportCalls.get(matterId) ?? 0) + 1);
      return opts.reportsByMatterId?.get(matterId) ?? null;
    },
    resolveEventDocuments: async (
      e: LegistarEvent,
    ): Promise<LegistarEventDocuments> => {
      resolveCalls.set(e.eventId, (resolveCalls.get(e.eventId) ?? 0) + 1);

      return Object.freeze({
        agendaFile: e.agendaFile ?? opts.inSiteAgendaByEventId?.get(e.eventId) ?? null,
        inSiteMinutesFile:
          e.minutesFile === null ? opts.inSiteMinutesByEventId?.get(e.eventId) ?? null : null,
        page: opts.inSitePageByEventId?.get(e.eventId) ?? EMPTY_IN_SITE_PAGE,
      });
    },
    readAgenda: async (agendaUrl: string): Promise<PrintedAgenda> => {
      agendasRead.push(agendaUrl);
      return opts.printedByAgendaFile?.get(agendaUrl) ?? NO_PRINTED_AGENDA;
    },
  };
  return Object.assign(client, {
    _calls: {
      get events(): number {
        return eventsCalls;
      },
      get matters(): number {
        return mattersCalls;
      },
      matterSinceDates,
      attachmentsByMatterId: attachmentsCalls,
      reportsByMatterId: reportCalls,
      itemsByEventId: itemsCalls,
      resolveByEventId: resolveCalls,
      agendasRead,
      bodiesRead,
    },
  });
}

export function eventItem(
  eventItemId: number,
  overrides: Partial<LegistarEventItem> = {},
): LegistarEventItem {
  return Object.freeze({
    eventItemId,
    agendaSequence: 1,
    minutesSequence: 1,
    agendaNumber: "1.",
    title: "ITEM",
    matterId: null,
    matterFile: null,
    passed: null,
    actionName: null,
    ...overrides,
  });
}

export function installLegistarFixture(): void {
  afterEach(() => {
    _resetClientFactoryForTesting();
  });
}
