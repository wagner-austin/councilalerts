import { parseOnBaseStructuralSourceConfig, summarizeSharedArchiveObservation } from "@councilalerts/civic-sources";
import { knownPlatformKeyMember, PlatformKeyType, STEALTH_USER_AGENT } from "@councilalerts/shared";
import { parseOnBaseOutlineHtml } from "../../../clients/onbase/agenda-item.js";
import { resolveOnBaseAgendaItems } from "../../../clients/onbase/agenda-items.js";
import type { OnBaseAgendaResolution } from "../../../clients/onbase/agenda-items.js";
import { createRealOnBaseClient } from "../../../clients/onbase/factory.js";
import type { MeetingDraft, PlatformAdapter, PlatformResolution } from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";
import { buildOnBaseMeetingDraft } from "./meeting-adapter.js";
import { fetchObpaArchiveMeetings } from "./obpa-fetcher.js";
import type { OnBaseMeetingRaw } from "./pure-helpers.js";
import { fetchRowSearchMeetings } from "./row-search.js";
import {
  checkPrefixMatchedZeroMeetings,
  matchingPrefix,
  mergeMeetingSources,
  projectSearchPageMeetingToRaw,
} from "./search-page.js";

export const ONBASE_ADAPTER: PlatformAdapter<OnBaseMeetingRaw> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseOnBaseStructuralSourceConfig(sourceConfig);
    const onbaseClient = createRealOnBaseClient(
      config.baseUrl,
      config.jurisdiction,
      STEALTH_USER_AGENT,
      ctx.httpClient,
    );
    const searchPageMeetings = config.searchMeetingTypeIds === undefined
      ? await onbaseClient.getSearchPageMeetings(config.instanceCode)
      : await fetchRowSearchMeetings(
        onbaseClient,
        config.instanceCode,
        config.searchMeetingTypeIds,
        ctx.archiveFloorDate,
        ctx.nowMs(),
      );
    const bodyMeetings = searchPageMeetings.filter((m) =>
      matchingPrefix(m.meetingTypeName, config.meetingTypeNamePrefixes) !== undefined,
    );
    checkPrefixMatchedZeroMeetings(
      config.meetingTypeNamePrefixes,
      config.instanceCode,
      searchPageMeetings,
      bodyMeetings,
    );
    const spaMeetings = bodyMeetings.map((m) =>
      projectSearchPageMeetingToRaw(m, config.baseUrl, config.instanceCode),
    );

    let allRawMeetings: readonly OnBaseMeetingRaw[];
    let candidateCount = searchPageMeetings.length;
    if (config.obpaAgency !== undefined) {
      const obpaMeetings = await fetchObpaArchiveMeetings(
        onbaseClient,
        config.baseUrl,
        new Date(ctx.nowMs()).getUTCFullYear(),
        config.obpaAgency,
      );
      candidateCount += obpaMeetings.length;
      allRawMeetings = mergeMeetingSources(spaMeetings, obpaMeetings);
    } else {
      allRawMeetings = Object.freeze(spaMeetings);
    }

    const dateOf = (raw: OnBaseMeetingRaw): string => raw.meetingDate;
    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: allRawMeetings,
      observation: summarizeSharedArchiveObservation(allRawMeetings, candidateCount, dateOf, null),
      dateOf,
      membersOf: (raw) => [knownPlatformKeyMember(PlatformKeyType.OnbaseMtgId, String(raw.meetingId))],
      reread: () => false,
      prepare: async (selection): Promise<PlatformResolution<OnBaseMeetingRaw>> => ({
        entries: selection.unseen,
        after: null,
        finish: null,
        supplemental: [],
        read: async (raw): Promise<MeetingDraft> => {
          let resolution: OnBaseAgendaResolution | null = null;
          if (raw.agendaViewUrl !== null) {
            const outlineHtml = await onbaseClient.getAgendaHtml({
              meetingId: raw.meetingId,
              instanceCode: config.instanceCode,
              doctype: 1,
            });
            const outline = parseOnBaseOutlineHtml(outlineHtml);
            resolution = await resolveOnBaseAgendaItems(
              outline,
              raw.meetingId,
              onbaseClient,
              config.instanceCode,
              policy.attachment,
            );
          }
          return buildOnBaseMeetingDraft(
            raw,
            config.jurisdiction,
            config.bodySlug,
            resolution,
            matchingPrefix(raw.meetingTypeName ?? "", config.meetingTypeNamePrefixes) ?? "",
          );
        },
      }),
    };
  },
};

export const parseOnBaseStructural = buildPlatformParser(ONBASE_ADAPTER);
