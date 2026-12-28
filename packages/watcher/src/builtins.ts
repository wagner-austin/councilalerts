import { SourceType } from "@councilalerts/shared";
import {
  registerParser,
  resetParserRegistry,
  type RegisteredItemsParser,
  type RegisteredMeetingsParser,
} from "./parsers/registry.js";
import {
  registerAction,
  resetActionRegistry,
} from "./actions/registry.js";
import {
  parseYoutubeChannel,
} from "./parsers/youtube-channel.js";
import {
  parseProvoxStructural,
} from "./parsers/meeting/provox-structural/index.js";
import {
  parseGranicusStructural,
} from "./parsers/meeting/granicus-structural/index.js";
import {
  parseOnBaseStructural,
} from "./parsers/meeting/onbase-structural/index.js";
import {
  parseOnBaseObpa,
} from "./parsers/onbase-obpa.js";
import {
  parseLegistarStructural,
} from "./parsers/meeting/legistar-structural/index.js";
import {
  parseCivicClerkStructural,
} from "./parsers/meeting/civicclerk-structural/index.js";
import {
  parsePrimeGovStructural,
} from "./parsers/meeting/primegov-structural/index.js";
import {
  parseCivicPlusArchiveCenterStructural,
  parseCivicPlusStructural,
} from "./parsers/meeting/civicplus-structural/index.js";
import {
  parseGovAccessArchiveStructural,
} from "./parsers/meeting/govaccess-archive-structural/index.js";
import {
  parseEScribeStructural,
} from "./parsers/meeting/escribe-structural/index.js";
import {
  parseDestinyStructural,
} from "./parsers/meeting/destiny-structural/index.js";
import {
  parseRevizeStructural,
} from "./parsers/meeting/revize-structural/index.js";
import {
  parseWordpressYearPagesStructural,
} from "./parsers/meeting/wordpress-year-pages-structural/index.js";
import {
  parseDnnDigitalAssetsStructural,
} from "./parsers/meeting/dnn-digital-assets-structural/index.js";
import {
  parseLaserfichePortalStructural,
} from "./parsers/meeting/laserfiche-portal-structural/index.js";
import {
  parseAgendaLinkStructural,
} from "./parsers/meeting/agendalink-structural/index.js";
import {
  extractPdfAction,
} from "./actions/extract-pdf/index.js";
import {
  transcribeMeetingAction,
} from "./actions/transcribe-meeting/index.js";
import {
  ingestMeetingAction,
} from "./actions/ingest-meeting/index.js";
import {
  linkMeetingDocumentsAction,
} from "./actions/link-meeting-documents.js";
import {
  redriveFailedTranscriptionsAction,
} from "./actions/redrive-failed-transcriptions.js";
import {
  redriveStrandedAttachmentsAction,
} from "./actions/redrive-stranded-attachments.js";

const BUILTIN_PARSERS: Readonly<
  Record<SourceType, RegisteredItemsParser | RegisteredMeetingsParser>
> = Object.freeze({
  [SourceType.YoutubeChannel]: { kind: "items", fn: parseYoutubeChannel },
  [SourceType.GranicusStructural]: { kind: "meetings", fn: parseGranicusStructural },
  [SourceType.ProvoxStructural]: { kind: "meetings", fn: parseProvoxStructural },
  [SourceType.OnbaseStructural]: { kind: "meetings", fn: parseOnBaseStructural },
  [SourceType.OnbaseObpa]: { kind: "items", fn: parseOnBaseObpa },
  [SourceType.LegistarStructural]: { kind: "meetings", fn: parseLegistarStructural },
  [SourceType.CivicClerkStructural]: { kind: "meetings", fn: parseCivicClerkStructural },
  [SourceType.PrimeGovStructural]: { kind: "meetings", fn: parsePrimeGovStructural },
  [SourceType.CivicplusStructural]: { kind: "meetings", fn: parseCivicPlusStructural },
  [SourceType.CivicplusArchiveStructural]: {
    kind: "meetings",
    fn: parseCivicPlusArchiveCenterStructural,
  },
  [SourceType.GovaccessArchiveStructural]: {
    kind: "meetings",
    fn: parseGovAccessArchiveStructural,
  },
  [SourceType.EscribeStructural]: { kind: "meetings", fn: parseEScribeStructural },
  [SourceType.DestinyStructural]: { kind: "meetings", fn: parseDestinyStructural },
  [SourceType.RevizeStructural]: { kind: "meetings", fn: parseRevizeStructural },
  [SourceType.WordpressYearPagesStructural]: {
    kind: "meetings",
    fn: parseWordpressYearPagesStructural,
  },
  [SourceType.DnnDigitalAssetsStructural]: {
    kind: "meetings",
    fn: parseDnnDigitalAssetsStructural,
  },
  [SourceType.LaserfichePortalStructural]: {
    kind: "meetings",
    fn: parseLaserfichePortalStructural,
  },
  [SourceType.AgendaLinkStructural]: { kind: "meetings", fn: parseAgendaLinkStructural },
});

export function registerBuiltinParsers(): void {
  resetParserRegistry();
  for (const sourceType of Object.values(SourceType)) {
    registerParser(sourceType, BUILTIN_PARSERS[sourceType]);
  }
}

export function registerBuiltinActions(): void {
  resetActionRegistry();
  registerAction("extract_pdf", { kind: "items", fn: extractPdfAction });
  registerAction("transcribe_meeting", {
    kind: "items",
    fn: transcribeMeetingAction,
  });
  registerAction("ingest_meeting", {
    kind: "meetings",
    fn: ingestMeetingAction,
  });

  registerAction("link_meeting_documents", {
    kind: "body",
    fn: linkMeetingDocumentsAction,
  });

  registerAction("redrive_stranded_attachments", {
    kind: "body",
    fn: redriveStrandedAttachmentsAction,
  });

  registerAction("redrive_failed_transcriptions", {
    kind: "body",
    fn: redriveFailedTranscriptionsAction,
  });
}
