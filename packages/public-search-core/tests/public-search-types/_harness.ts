import { MeetingType } from "@councilalerts/public-portal";
import { MeetingLinkRole } from "../../src/archive-types.js";
import type {
  Document,
  DocumentPage,
  MeetingLink,
  PublicSearchMatch,
} from "../../src/archive-types.js";

export const FULLERTON_MINUTES_LINKS: readonly [MeetingLink, MeetingLink] = [
  {
    meetingId: 48742,
    date: "2025-01-07",
    meetingType: MeetingType.Regular,
    meetingName: "City Council - Successor Agency - Housing Authority on 2025-01-07 5:30 PM",
    jurisdiction: "fullerton",
    body: "council",
    role: MeetingLinkRole.Minutes,
    agendaItem: null,
    agendaUrl: "https://fullerton.granicus.com/AgendaViewer.php?view_id=2&clip_id=1989",
    videoUrl: "https://fullerton.granicus.com/player/clip/1989?view_id=2",
  },
  {
    meetingId: 48741,
    date: "2025-01-21",
    meetingType: MeetingType.Regular,
    meetingName: "City Council - Successor Agency - Housing Authority on 2025-01-21 5:30 PM",
    jurisdiction: "fullerton",
    body: "council",
    role: MeetingLinkRole.Attachment,
    agendaItem: { id: 79705, number: "1.", title: "JANUARY 7, 2025 MEETING MINUTES" },
    agendaUrl: "https://fullerton.granicus.com/AgendaViewer.php?view_id=2&clip_id=1990",
    videoUrl: "https://fullerton.granicus.com/player/clip/1990?view_id=2",
  },
];

export function makeSearchHit(overrides?: Partial<PublicSearchMatch>): PublicSearchMatch {
  return {
    title: "City Budget FY 2025-2027",
    documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    pageNumber: 3,
    snippet: "The <<General Fund>> balance is $42M",
    rank: 0.03456789,
    category: "irvine.finance.adopted-budget",
    source: "https://example.com/budget.pdf",
    firstPageTimestamp: "",
    deepLinkSeconds: null,
    meetingDate: null,
    meetingLinks: [],
    homeMeetingId: null,
    groupMatchCount: 1,
    matchingPages: [3],
    matchingPageCount: 1,
    ...overrides,
  };
}

export function makeDocument(overrides?: Partial<Document>): Document {
  return {
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    tenantId: "00000000-0000-0000-00ca-000000000001",
    title: "City Budget FY 2025-2027",
    source: "https://example.com/budget.pdf",
    pageCount: 150,
    format: "pdf",
    category: "irvine.finance.adopted-budget",
    metadata: {},
    contentHash: "abc123",
    createdAt: new Date("2025-01-01"),
    meetingDate: "2025-06-10",
    ...overrides,
  };
}

export function makeDocumentPage(overrides?: Partial<DocumentPage>): DocumentPage {
  return {
    id: "11111111-2222-3333-4444-555555555555",
    documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    pageNumber: 1,
    content: "General Fund Overview\nThe city maintains a balanced budget...",
    ...overrides,
  };
}

