export interface ScheduledMeetingLinks {
  readonly agendaUrl: string | null;
  readonly videoUrl: string | null;
}

const SCHEDULED_LINK_HTTP_PATTERN: RegExp = /^https?:\/\/\S+$/;

export function assertScheduledMeetingLinks(
  scheduled: boolean,
  scheduledLinks: ScheduledMeetingLinks | null,
  field: string,
): void {
  if (!scheduled) {
    if (scheduledLinks !== null) {
      throw new Error(
        `${field}: scheduledLinks must be null when scheduled is false`,
      );
    }
    return;
  }
  if (scheduledLinks === null) {
    return;
  }
  if (scheduledLinks.agendaUrl === null && scheduledLinks.videoUrl === null) {
    throw new Error(
      `${field}: scheduledLinks must carry at least one http(s) link`,
    );
  }
  if (
    scheduledLinks.agendaUrl !== null &&
    !SCHEDULED_LINK_HTTP_PATTERN.test(scheduledLinks.agendaUrl)
  ) {
    throw new Error(
      `${field}: scheduledLinks.agendaUrl must be an http(s) URL without whitespace`,
    );
  }
  if (
    scheduledLinks.videoUrl !== null &&
    !SCHEDULED_LINK_HTTP_PATTERN.test(scheduledLinks.videoUrl)
  ) {
    throw new Error(
      `${field}: scheduledLinks.videoUrl must be an http(s) URL without whitespace`,
    );
  }
}
