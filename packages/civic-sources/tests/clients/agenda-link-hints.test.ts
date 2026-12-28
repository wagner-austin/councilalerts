import { describe, expect, it } from "vitest";
import { PlatformKeyType } from "@councilalerts/shared";

import { extractAgendaDocumentLinkHints } from "../../src/clients/agenda-link-hints.js";
import { parseAgendaLinkAgendaKey } from "../../src/clients/agendalink/urls.js";
import { parseDestinyAgendaFolderPrefix } from "../../src/clients/destiny/urls.js";
import { parseGranicusAgendaKeys } from "../../src/clients/granicus/urls.js";
import { parseLaserficheDocIdParam } from "../../src/clients/laserfiche-portal/urls.js";
import { parseLegistarAgendaKey } from "../../src/clients/legistar/urls.js";
import { parseOnBaseAgendaKey } from "../../src/clients/onbase/urls.js";
import { parsePrimeGovMeetingTemplateParam } from "../../src/clients/primegov/urls.js";
import { parseQuestysAgendaFolderPrefix } from "../../src/clients/questys/urls.js";

describe("per-platform agenda URL parsers", () => {
  it("parseGranicusAgendaKeys derives event_id and clip_id on AgendaViewer/GeneratedAgendaViewer only", () => {
    expect(
      parseGranicusAgendaKeys("https://irvine.granicus.com/AgendaViewer.php?view_id=68&event_id=2966"),
    ).toEqual([{ keyType: PlatformKeyType.GranicusEventId, keyValue: "2966" }]);
    expect(
      parseGranicusAgendaKeys("https://irvine.granicus.com/GeneratedAgendaViewer.php?view_id=68&event_id=101&clip_id=202"),
    ).toEqual([
      { keyType: PlatformKeyType.GranicusEventId, keyValue: "101" },
      { keyType: PlatformKeyType.GranicusClipId, keyValue: "202" },
    ]);
    expect(parseGranicusAgendaKeys("https://irvine.granicus.com/AgendaViewer.php?event_id=abc")).toEqual([]);
    expect(parseGranicusAgendaKeys("https://irvine.granicus.com/MediaPlayer.php?clip_id=99")).toEqual([]);
    expect(parseGranicusAgendaKeys("not-a-url")).toEqual([]);
  });

  it("parseAgendaLinkAgendaKey derives 24-hex agendalink_agenda_id", () => {
    expect(
      parseAgendaLinkAgendaKey(
        "https://files.justmeetings.com/breaca/pdfs/agenda/6aeb74f7e8ff978aac96e07b/CityCouncil.pdf",
      ),
    ).toEqual({
      keyType: PlatformKeyType.AgendaLinkAgendaId,
      keyValue: "6aeb74f7e8ff978aac96e07b",
    });
    expect(parseAgendaLinkAgendaKey("https://files.justmeetings.com/breaca/pdfs/minutes/6aeb74f7e8ff978aac96e07b/m.pdf")).toBeNull();
    expect(parseAgendaLinkAgendaKey("not-a-url")).toBeNull();
  });

  it("parseLegistarAgendaKey derives legistar_event_id on legistar hosts only", () => {
    expect(
      parseLegistarAgendaKey(
        "https://fullerton.legistar1.com/fullerton/meetings/2026/10/2727_A_City_Council_Agenda.pdf",
      ),
    ).toEqual({ keyType: PlatformKeyType.LegistarEventId, keyValue: "2727" });
    expect(
      parseLegistarAgendaKey(
        "https://fullerton.legistar.com/fullerton/meetings/2026/1/99_A_Agenda.pdf",
      ),
    ).toEqual({ keyType: PlatformKeyType.LegistarEventId, keyValue: "99" });
    expect(
      parseLegistarAgendaKey("https://example.com/fullerton/meetings/2026/10/2727_A_Agenda.pdf"),
    ).toBeNull();
    expect(
      parseLegistarAgendaKey("https://fullerton.legistar1.com/fullerton/meetings/2026/10/2727_M_Minutes.pdf"),
    ).toBeNull();
    expect(parseLegistarAgendaKey("not-a-url")).toBeNull();
  });

  it("parseOnBaseAgendaKey derives onbase_mtg_id from query meetingId or filename suffix", () => {
    expect(
      parseOnBaseAgendaKey(
        "https://dms.missionviejo.gov/OnBaseAgendaOnline/Documents/DownloadFileBytes/Agenda.pdf?documentType=1&meetingId=8666",
      ),
    ).toEqual({ keyType: PlatformKeyType.OnbaseMtgId, keyValue: "8666" });
    expect(
      parseOnBaseAgendaKey(
        "https://dms.missionviejo.gov/OnBaseAgendaOnline/Documents/DownloadFile/Council_4321_Agenda.pdf?documentType=1",
      ),
    ).toEqual({ keyType: PlatformKeyType.OnbaseMtgId, keyValue: "4321" });
    expect(
      parseOnBaseAgendaKey(
        "https://dms.missionviejo.gov/OnBaseAgendaOnline/Documents/DownloadFileBytes/Other.pdf?meetingId=abc",
      ),
    ).toBeNull();
    expect(
      parseOnBaseAgendaKey("https://example.com/Documents/DownloadFile?meetingId=8666"),
    ).toBeNull();
    expect(parseOnBaseAgendaKey("not-a-url")).toBeNull();
  });

  it("parsePrimeGovMeetingTemplateParam extracts meetingTemplateId on primegov hosts only", () => {
    expect(
      parsePrimeGovMeetingTemplateParam(
        "https://santa-ana.primegov.com/Public/CompiledDocument?meetingTemplateId=25989&compileOutputType=1",
      ),
    ).toEqual({ paramName: "meetingTemplateId", paramValue: "25989" });
    expect(
      parsePrimeGovMeetingTemplateParam("https://santa-ana.primegov.com/Public/CompiledDocument?meetingTemplateId=bad"),
    ).toBeNull();
    expect(
      parsePrimeGovMeetingTemplateParam("https://example.com/Public/CompiledDocument?meetingTemplateId=25989"),
    ).toBeNull();
    expect(parsePrimeGovMeetingTemplateParam("not-a-url")).toBeNull();
  });

  it("parseLaserficheDocIdParam extracts docid on ElectronicFile.aspx only", () => {
    expect(
      parseLaserficheDocIdParam(
        "https://portal.laserfiche.com/Portal/ElectronicFile.aspx?docid=672576&repo=r-0ead2617",
      ),
    ).toEqual({ paramName: "docid", paramValue: "672576" });
    expect(
      parseLaserficheDocIdParam("https://portal.laserfiche.com/Portal/ElectronicFile.aspx?docid=abc"),
    ).toBeNull();
    expect(
      parseLaserficheDocIdParam("https://ecms.newportbeachca.gov/WEB/DocView.aspx?id=3304707&repo=CNB"),
    ).toBeNull();
    expect(parseLaserficheDocIdParam("not-a-url")).toBeNull();
  });

  it("parseQuestysAgendaFolderPrefix extracts /questys_pub/<id>/ for .htm, .html, and Agenda__.htm", () => {
    expect(
      parseQuestysAgendaFolderPrefix("https://local.anaheim.net/docs_agend/questys_pub/52117/Agenda.html"),
    ).toBe("/questys_pub/52117/");
    expect(
      parseQuestysAgendaFolderPrefix("https://local.anaheim.net/docs_agend/questys_pub/3152/Agenda__.htm"),
    ).toBe("/questys_pub/3152/");
    expect(
      parseQuestysAgendaFolderPrefix("https://local.anaheim.net/docs_agend/questys_pub/52117/Other.pdf"),
    ).toBeNull();
    expect(parseQuestysAgendaFolderPrefix("not-a-url")).toBeNull();
  });

  it("parseDestinyAgendaFolderPrefix extracts /<prefix>docs/<year>/<mt>/<folder>/ on public.destinyhosted.com only", () => {
    expect(
      parseDestinyAgendaFolderPrefix(
        "https://public.destinyhosted.com/cypredocs/2026/CCREG/20261208_386/AGENDApacket_12-08-26_1101_385.pdf",
      ),
    ).toBe("/cypredocs/2026/CCREG/20261208_386/");
    expect(
      parseDestinyAgendaFolderPrefix("https://example.com/cypredocs/2026/CCREG/20261208_386/a.pdf"),
    ).toBeNull();
    expect(
      parseDestinyAgendaFolderPrefix("https://public.destinyhosted.com/agenda_publish.cfm?id=29773"),
    ).toBeNull();
    expect(parseDestinyAgendaFolderPrefix("not-a-url")).toBeNull();
  });
});

describe("extractAgendaDocumentLinkHints", () => {
  it("delegates cleanly across all platform owners and returns empty hints for unrecognized URLs", () => {
    expect(
      extractAgendaDocumentLinkHints("https://irvine.granicus.com/AgendaViewer.php?view_id=68&event_id=42"),
    ).toEqual({
      platformKeys: [{ keyType: PlatformKeyType.GranicusEventId, keyValue: "42" }],
      agendaUrlQueryParams: [],
      attachmentUrlPrefixes: [],
    });
    expect(
      extractAgendaDocumentLinkHints("https://files.justmeetings.com/breaca/pdfs/agenda/6aeb74f7e8ff978aac96e07b/a.pdf"),
    ).toEqual({
      platformKeys: [{ keyType: PlatformKeyType.AgendaLinkAgendaId, keyValue: "6aeb74f7e8ff978aac96e07b" }],
      agendaUrlQueryParams: [],
      attachmentUrlPrefixes: [],
    });
    expect(
      extractAgendaDocumentLinkHints("https://fullerton.legistar1.com/fullerton/meetings/2026/10/2727_A_Agenda.pdf"),
    ).toEqual({
      platformKeys: [{ keyType: PlatformKeyType.LegistarEventId, keyValue: "2727" }],
      agendaUrlQueryParams: [],
      attachmentUrlPrefixes: [],
    });
    expect(
      extractAgendaDocumentLinkHints("https://dms.missionviejo.gov/OnBaseAgendaOnline/Documents/DownloadFileBytes/Agenda.pdf?meetingId=8666"),
    ).toEqual({
      platformKeys: [{ keyType: PlatformKeyType.OnbaseMtgId, keyValue: "8666" }],
      agendaUrlQueryParams: [],
      attachmentUrlPrefixes: [],
    });
    expect(
      extractAgendaDocumentLinkHints("https://sealbeach.primegov.com/Public/CompiledDocument?meetingTemplateId=8541&compileOutputType=1"),
    ).toEqual({
      platformKeys: [],
      agendaUrlQueryParams: [{ paramName: "meetingTemplateId", paramValue: "8541" }],
      attachmentUrlPrefixes: [],
    });
    expect(
      extractAgendaDocumentLinkHints("https://portal.laserfiche.com/Portal/ElectronicFile.aspx?docid=672576&repo=r-0ead2617"),
    ).toEqual({
      platformKeys: [],
      agendaUrlQueryParams: [{ paramName: "docid", paramValue: "672576" }],
      attachmentUrlPrefixes: [],
    });
    expect(
      extractAgendaDocumentLinkHints("https://local.anaheim.net/docs_agend/questys_pub/52117/Agenda.html"),
    ).toEqual({
      platformKeys: [],
      agendaUrlQueryParams: [],
      attachmentUrlPrefixes: ["/questys_pub/52117/"],
    });
    expect(
      extractAgendaDocumentLinkHints("https://public.destinyhosted.com/cypredocs/2026/CCREG/20261208_386/AGENDA.pdf"),
    ).toEqual({
      platformKeys: [],
      agendaUrlQueryParams: [],
      attachmentUrlPrefixes: ["/cypredocs/2026/CCREG/20261208_386/"],
    });
    expect(
      extractAgendaDocumentLinkHints("https://ecms.newportbeachca.gov/WEB/DocView.aspx?id=3304707&repo=CNB"),
    ).toEqual({
      platformKeys: [],
      agendaUrlQueryParams: [],
      attachmentUrlPrefixes: [],
    });
  });
});
