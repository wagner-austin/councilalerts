import { isMeetingDocumentUrl } from "../meeting-document-url.js";
import { isYouTubeRecordingUrl } from "../recording-url.js";
import { cleanText, loadHtml } from "../html-dom.js";

export interface RevizeDetail {

  readonly recordingHrefs: readonly string[];

  readonly files: readonly RevizeDetailFile[];
}

export interface RevizeDetailFile {

  readonly href: string;

  readonly title: string;
}

const CHANNEL = /^https?:\/\/(?:www\.)?youtube\.com\/@/;

const AUDIO_FILE = /^[^:]+\.(?:mp3|m4a)(?:[?#]|$)/i;

const ADDITIONAL = "Additional Documents:";

export function parseRevizeDetail(html: string): RevizeDetail {
  const $ = loadHtml(html);
  const heading = $("div.agendadetail h3.agenda_header")
    .toArray()
    .find((h) => cleanText($(h)) === ADDITIONAL);
  if (heading === undefined) {
    throw new Error(`REVIZE_DETAIL_MALFORMED: the page has no "${ADDITIONAL}" heading`);
  }
  const recordingHrefs: string[] = [];
  const files: RevizeDetailFile[] = [];
  for (const link of $(heading).nextAll().find("a[href]").toArray()) {
    const href = String($(link).attr("href")).trim();
    if (isYouTubeRecordingUrl(href)) {
      recordingHrefs.push(href);
    } else if (isMeetingDocumentUrl(href) || AUDIO_FILE.test(href)) {
      files.push({ href, title: cleanText($(link)) });
    } else if (!CHANNEL.test(href)) {
      throw new Error(`REVIZE_DETAIL_MALFORMED: "${ADDITIONAL}" links "${href}", which is no recording, document or audio file`);
    }
  }
  return { recordingHrefs: Object.freeze(recordingHrefs), files: Object.freeze(files) };
}
