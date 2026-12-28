import {
  type HttpClient,
  type HttpMiddleware,
  type HttpResponse,
  type StreamingHttpResponse,
} from "@councilalerts/shared";
import type { LegistarEvent } from "../../../src/clients/legistar/types.js";

export function makeEvent(overrides: Partial<LegistarEvent>): LegistarEvent {
  return Object.freeze({
    eventId: 1,
    bodyId: 138,
    bodyName: "BOARD OF DIRECTORS",
    eventDate: "2026-06-24T00:00:00",
    eventTime: "6:00 PM",
    eventLocation: null,
    agendaFile: null,
    minutesFile: null,
    media: null,
    inSiteUrl: "https://ocsd.legistar.com/MeetingDetail.aspx?LEGID=1",
    comment: null,
    agendaStatusName: null,
    agendaLastPublishedUtc: null,
    ...overrides,
  });
}

export function rewriteLegistarToStub(stubBaseUrl: string): HttpMiddleware {
  const rewrite = (url: string): string =>
    url.replace(
      /^https:\/\/(?:webapi|[a-z0-9-]+)\.legistar\.com/,
      stubBaseUrl,
    );
  return (next: HttpClient): HttpClient => ({
    async get(url, options): Promise<HttpResponse> {
      return next.get(rewrite(url), options);
    },
    async post(url, options): Promise<HttpResponse> {
      return next.post(rewrite(url), options);
    },
    async stream(url, options): Promise<StreamingHttpResponse> {
      return next.stream(rewrite(url), options);
    },
  });
}
