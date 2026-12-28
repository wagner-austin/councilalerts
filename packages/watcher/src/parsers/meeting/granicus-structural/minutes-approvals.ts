import {
  buildMinutesFilesByDate,
  extractIsoDates,
  finalizeParsedMeeting,
  minutesApprovalDeclarations,
  minutesApprovalsOfParsedItems,
  minutesUrlForSession,
} from "@councilalerts/civic-sources";
import { buildPacketExhibitAttachment } from "../../agenda-pdf/printed-packet.js";
import { meetingMinutesTitle } from "../../agenda-pdf/minutes-spans.js";
import type {
  MinutesApprovalDeclarations,
  MinutesApprovalSource,
  ParsedAgendaItem,
  ParsedAttachment,
  ParsedMeeting,
} from "@councilalerts/civic-sources";

import type { GranicusClient } from "../../../clients/granicus/client.js";
import type { HostedMinutes } from "../hosted-minutes.js";

export function approvedMinutes(
  resolved: readonly ParsedMeeting[],
  source: MinutesApprovalSource,
  meetingDates: ReadonlySet<string>,
): HostedMinutes {
  const newestFirst = [...resolved].sort((a, b) => b.date.localeCompare(a.date));

  const byDate = buildMinutesFilesByDate(
    minutesApprovalsOfParsedItems(
      newestFirst.flatMap((meeting) => meeting.agendaItems),
      minutesApprovalDeclarations(source),
    ),
    meetingDates,
    null,
  );
  return (date, meetingType) => minutesUrlForSession(byDate, date, meetingType);
}

export async function splitApprovalReports(
  items: readonly ParsedAgendaItem[],
  source: MinutesApprovalSource,
  client: Pick<GranicusClient, "splitMinutesReport">,
): Promise<readonly ParsedAgendaItem[]> {
  const declarations = minutesApprovalDeclarations(source);
  const out: ParsedAgendaItem[] = [];
  for (const item of items) {
    const spans = await approvalReportSpans(item, declarations, client);
    out.push(spans === null ? item : Object.freeze({ ...item, attachments: Object.freeze([...item.attachments, ...spans]) }));
  }
  return Object.freeze(out);
}

async function approvalReportSpans(
  item: ParsedAgendaItem,
  declarations: MinutesApprovalDeclarations,
  client: Pick<GranicusClient, "splitMinutesReport">,
): Promise<readonly ParsedAttachment[] | null> {
  const [approval] = minutesApprovalsOfParsedItems([item], declarations);
  if (approval === undefined) return null;
  const [file, ...others] = approval.files;
  const dates = extractIsoDates(approval.title);
  if (file === undefined || others.length > 0 || dates.length < 2) return null;
  const split = await client.splitMinutesReport(file.url, dates);
  return split === null
    ? null
    : split.meetings.map((meeting) =>
      buildPacketExhibitAttachment(file.url, { title: meetingMinutesTitle(meeting.date), pages: meeting.pages }),
    );
}

export function withApprovedMinutes(meetings: readonly ParsedMeeting[], approved: HostedMinutes): readonly ParsedMeeting[] {
  return Object.freeze(
    meetings.map((meeting) => {
      if (meeting.minutesUrl !== null) return meeting;
      const minutesUrl = approved(meeting.date, meeting.meetingType);
      return minutesUrl === null ? meeting : finalizeParsedMeeting({ ...meeting, minutesUrl });
    }),
  );
}
