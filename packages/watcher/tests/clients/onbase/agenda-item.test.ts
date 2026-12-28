import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  parseOnBaseItemDetailHtml,
  parseOnBaseOutlineHtml,
} from "../../../src/clients/onbase/agenda-item.js";
import type {
  OnBaseAgendaItemDetail,
  OnBaseAgendaItemDetailFound,
  OnBaseAgendaItemDetailNotFound,
} from "../../../src/clients/onbase/agenda-item.js";
import { createRealOnBaseClient } from "../../../src/clients/onbase/factory.js";
import { createRealHttpClient, startStubServer } from "@councilalerts/shared";
import type { StubServer } from "@councilalerts/shared";

import { UA } from "./_helpers.js";

describe("parseOnBaseOutlineHtml", () => {
  it("decodes every loadAgendaItem anchor into a typed OnBaseAgendaOutlineEntry in source order", () => {
    const html = `
      <html><body><div id="main-content">
        <a href="javascript:loadAgendaItem(42470,true)">PUBLIC HEARINGS</a>
        <a href="javascript:loadAgendaItem(141017,false)">1. MINUTES 5-27-26</a>
        <a href="javascript:loadAgendaItem(42471,true)">COMMISSION BUSINESS</a>
        <a href="javascript:loadAgendaItem(141025,false)">2. ANOTHER ITEM</a>
      </div></body></html>`;
    const entries = parseOnBaseOutlineHtml(html);
    expect(entries).toHaveLength(4);
    expect(entries[0]).toEqual({
      itemId: 42470,
      isSection: true,
      anchorText: "PUBLIC HEARINGS",
    });
    expect(entries[1]).toEqual({
      itemId: 141017,
      isSection: false,
      anchorText: "1. MINUTES 5-27-26",
    });
    expect(entries[2]?.isSection).toBe(true);
    expect(entries[3]?.isSection).toBe(false);
  });

  it("returns an empty array when the HTML has no loadAgendaItem anchors", () => {
    const html =
      "<html><body><div>no items here, just chrome</div></body></html>";
    expect(parseOnBaseOutlineHtml(html)).toEqual([]);
  });

  it("tolerates extra anchor attributes + collapses inner-tag whitespace in the anchor body", () => {
    const html =
      `<a id="x" class="y" href='javascript:loadAgendaItem(99,false)' style="text-decoration:none">` +
      `<span>3.</span>&nbsp;<span>NOISY  LABEL</span></a>`;
    const entries = parseOnBaseOutlineHtml(html);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.itemId).toBe(99);
    expect(entries[0]?.isSection).toBe(false);
    expect(entries[0]?.anchorText).toBe("3. NOISY LABEL");
  });

  it("decodes named + numeric HTML entities in anchor text", () => {
    const html =
      `<a href="javascript:loadAgendaItem(1,false)">Title &amp; Co. &#xa0;Item &lt;X&gt; &quot;test&quot; &apos;ok&apos; &#62;</a>`;
    const entries = parseOnBaseOutlineHtml(html);
    expect(entries[0]?.anchorText).toBe("Title & Co. Item <X> \"test\" 'ok' >");
  });
});

function expectDetail(
  result: OnBaseAgendaItemDetailFound | OnBaseAgendaItemDetailNotFound,
): OnBaseAgendaItemDetail {
  if (result.kind !== "detail") {
    throw new Error(`expected kind="detail", got kind="${result.kind}"`);
  }
  return result.detail;
}

describe("parseOnBaseItemDetailHtml", () => {
  const BASE = "https://records.cityofirvine.org";

  it("decodes title + one attachment from the canonical detail HTML", () => {
    const html = `
      <html><body>
        <h2 class="header item-view-title">Item Details</h2>
        <span class="item-view-title-text">MINUTES 5-27-26</span>
        <h2 class="header item-view-header">Supporting Documents</h2>
        <a href="/OnBaseAgendaOnlineZA/Documents/DownloadFile/5-27-26%20ZA%20-%20MINUTES.pdf?documentType=1&meetingId=5186&itemId=141017&publishId=51254&isSection=False&isAttachment=True" id="lnkAttachment_4588613" title="View PDF of 5-27-26 ZA - MINUTES in a new tab">
          <img src="/OnBaseAgendaOnlineZA/Images/PDF_16x16.png" />
          5-27-26 ZA - MINUTES
        </a>
      </body></html>`;
    const detail = expectDetail(
      parseOnBaseItemDetailHtml(html, BASE, "ZA", 141017, 1),
    );
    expect(detail.itemId).toBe(141017);
    expect(detail.title).toBe("MINUTES 5-27-26");
    expect(detail.attachments).toHaveLength(1);
    expect(detail.attachments[0]?.title).toBe("5-27-26 ZA - MINUTES");

    expect(detail.attachments[0]?.url).toBe(
      `${BASE}/OnBaseAgendaOnlineZA/Documents/DownloadFileBytes/5-27-26%20ZA%20-%20MINUTES.pdf?documentType=1&meetingId=5186&itemId=141017&publishId=51254&isSection=False&isAttachment=True`,
    );
    expect(detail.attachments[0]?.documentType).toBe(1);
  });

  it("rewrites DownloadFile to DownloadFileBytes — the href is not the file (PM-116 regression)", () => {

    const html = `
      <span class="item-view-title-text">STAFF REPORT</span>
      <h2 class="header item-view-header">Supporting Documents</h2>
      <a href="/OnBaseAgendaOnlineSC/Documents/DownloadFile/report.pdf?documentType=1&meetingId=5248&isAttachment=True">Report</a>`;
    const detail = expectDetail(
      parseOnBaseItemDetailHtml(html, BASE, "SC", 1, 1),
    );
    const url = detail.attachments[0]?.url ?? "";
    expect(url).toContain("/Documents/DownloadFileBytes/report.pdf");

    expect(/\/Documents\/DownloadFile\//.test(url)).toBe(false);

    expect(url).toContain("documentType=1&meetingId=5248&isAttachment=True");
  });

  it("decodes HTML-entity-escaped hrefs (&amp;) into plain & URLs — the real server byte shape (PM-95 regression)", () => {

    const html = `
      <span class="item-view-title-text">ITEM 1 MINUTES</span>
      <h2 class="header item-view-header">Supporting Documents</h2>
      <a href="/OnBaseAgendaOnlineAAC/Documents/DownloadFile/ITEM%201%20MINUTES.PDF.pdf?documentType=1&amp;meetingId=5202&amp;itemId=141386&amp;publishId=51407&amp;isSection=False&amp;isAttachment=True" id="lnkAttachment_1">
        <img src="x" />ITEM 1 MINUTES
      </a>`;
    const detail = expectDetail(
      parseOnBaseItemDetailHtml(html, BASE, "AAC", 141386, 1),
    );
    expect(detail.attachments).toHaveLength(1);
    expect(detail.attachments[0]?.url).toBe(
      `${BASE}/OnBaseAgendaOnlineAAC/Documents/DownloadFileBytes/ITEM%201%20MINUTES.PDF.pdf?documentType=1&meetingId=5202&itemId=141386&publishId=51407&isSection=False&isAttachment=True`,
    );
    expect(detail.attachments[0]?.documentType).toBe(1);
  });

  it("decodes minutes (documentType=2) attachments via the documentType query param", () => {
    const html = `
      <span class="item-view-title-text">MINUTES APPROVAL</span>
      <h2 class="header item-view-header">Supporting Documents</h2>
      <a href="/OnBaseAgendaOnlineIAC/Documents/DownloadFile/x.pdf?documentType=2&meetingId=1&isAttachment=True">Minutes PDF</a>`;
    const detail = expectDetail(
      parseOnBaseItemDetailHtml(html, BASE, "IAC", 100, 1),
    );
    expect(detail.attachments[0]?.documentType).toBe(2);
  });

  it("returns an empty attachments array when the Supporting Documents header is absent (section detail / procedural item)", () => {
    const html = `
      <span class="item-view-title-text">CALL TO ORDER</span>
      <div>no supporting docs section</div>`;
    const detail = expectDetail(
      parseOnBaseItemDetailHtml(html, BASE, "IAC", 50, 1),
    );
    expect(detail.title).toBe("CALL TO ORDER");
    expect(detail.attachments).toHaveLength(0);
  });

  it("falls back to the item title when an attachment anchor body strips to empty", () => {
    const html = `
      <span class="item-view-title-text">FOO</span>
      <h2 class="header item-view-header">Supporting Documents</h2>
      <a href="/OnBaseAgendaOnlineZA/Documents/DownloadFile/blank.pdf?documentType=1&isAttachment=True"><img src="x" /></a>`;
    const detail = expectDetail(
      parseOnBaseItemDetailHtml(html, BASE, "ZA", 1, 1),
    );
    expect(detail.attachments[0]?.title).toBe("FOO");
  });

  it("throws when the item-view-title-text span is missing (server contract drift)", () => {
    expect(() =>
      parseOnBaseItemDetailHtml(
        "<html><body><p>no title span</p></body></html>",
        BASE,
        "ZA",
        999,
        1,
      ),
    ).toThrow(/missing <span class="item-view-title-text">/);
  });

  it("throws when an attachment URL omits the documentType query param", () => {
    const html = `
      <span class="item-view-title-text">FOO</span>
      <h2 class="header item-view-header">Supporting Documents</h2>
      <a href="/OnBaseAgendaOnlineZA/Documents/DownloadFile/x.pdf?meetingId=1&isAttachment=True">Bad Link</a>`;
    expect(() =>
      parseOnBaseItemDetailHtml(html, BASE, "ZA", 1, 1),
    ).toThrow(/missing documentType=/);
  });

  it("throws when an attachment URL carries a documentType outside the {1,2} set", () => {
    const html = `
      <span class="item-view-title-text">FOO</span>
      <h2 class="header item-view-header">Supporting Documents</h2>
      <a href="/OnBaseAgendaOnlineZA/Documents/DownloadFile/x.pdf?documentType=99&meetingId=1&isAttachment=True">Weird Link</a>`;
    expect(() =>
      parseOnBaseItemDetailHtml(html, BASE, "ZA", 1, 1),
    ).toThrow(/documentType=99 is outside the known set/);
  });

  it("ignores anchors whose href lacks the isAttachment=True discriminator (nav links inside the doc block)", () => {
    const html = `
      <span class="item-view-title-text">FOO</span>
      <h2 class="header item-view-header">Supporting Documents</h2>
      <a href="/OnBaseAgendaOnlineZA/Documents/DownloadFile/legit.pdf?documentType=1&meetingId=1&isAttachment=True">Real</a>
      <a href="/OnBaseAgendaOnlineZA/Documents/DownloadFile/nav.pdf?documentType=1&meetingId=1">Nav-like</a>`;
    const detail = expectDetail(
      parseOnBaseItemDetailHtml(html, BASE, "ZA", 1, 1),
    );
    expect(detail.attachments).toHaveLength(1);
    expect(detail.attachments[0]?.title).toBe("Real");
  });

  it("classifies the server's 200 'Item not found' fragment as a dangling id, not drift", () => {

    const html =
      '\r\nItem not found<div class="backToMeetingContent">\r\n' +
      '\t<a href="#" onclick="focusBackToTreeItem(); return false;" title="Navigates back to the currently selected section or item in the meeting outline">Back to Meeting Outline</a>\r\n' +
      "</div>";
    const result = parseOnBaseItemDetailHtml(html, BASE, "Sust", 140607, 1);
    expect(result.kind).toBe("not_found");
    if (result.kind !== "not_found") {
      throw new Error("expected the not_found arm");
    }
    expect(result.itemId).toBe(140607);
  });

  it("prefers a real title span over the not-found sentinel", () => {

    const html =
      '<span class="item-view-title-text">Item not found</span>\r\n' +
      'Item not found<div class="backToMeetingContent"></div>';
    const detail = expectDetail(
      parseOnBaseItemDetailHtml(html, BASE, "Sust", 7, 1),
    );
    expect(detail.title).toBe("Item not found");
    expect(detail.itemId).toBe(7);
  });

  it("does not classify a detail fragment that merely mentions the phrase mid-body", () => {

    const html = '<div>see also: Item not found<div class="backToMeetingContent"></div></div>';
    expect(() =>
      parseOnBaseItemDetailHtml(html, BASE, "Sust", 8, 1),
    ).toThrow(/missing <span class="item-view-title-text">/);
  });
});

let stub: StubServer;

beforeEach(async () => {
  stub = await startStubServer();
});

afterEach(async () => {
  await stub.stop();
});

describe("createRealOnBaseClient.getAgendaItemDetail (real HTTP)", () => {
  it("builds the documented URL + threads itemId + isSection + type", async () => {
    stub.setResponse({
      status: 200,
      body: `<span class="item-view-title-text">FOO</span>`,
      contentType: "text/html",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    const detail = expectDetail(
      await client.getAgendaItemDetail({
        meetingId: 5186,
        itemId: 141017,
        isSection: false,
        instanceCode: "ZA",
        doctype: 1,
      }),
    );
    expect(detail.title).toBe("FOO");
    expect(detail.itemId).toBe(141017);
    const recorded = stub.recorded[0];
    if (recorded === undefined) throw new Error("expected a recorded request");
    expect(recorded.method).toBe("GET");
    const u = new URL(stub.url + recorded.path);
    expect(u.pathname).toBe(
      "/OnBaseAgendaOnlineZA/Meetings/ViewMeetingAgendaItem",
    );
    expect(u.searchParams.get("meetingId")).toBe("5186");
    expect(u.searchParams.get("itemId")).toBe("141017");
    expect(u.searchParams.get("isSection")).toBe("false");
    expect(u.searchParams.get("type")).toBe("agenda");
  });

  it("threads isSection=true and type=minutes for doctype 2 + section calls", async () => {
    stub.setResponse({
      status: 200,
      body: `<span class="item-view-title-text">SECTION HEADER</span>`,
      contentType: "text/html",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await client.getAgendaItemDetail({
      meetingId: 1,
      itemId: 42470,
      isSection: true,
      instanceCode: "ZA",
      doctype: 2,
    });
    const recorded = stub.recorded[0];
    if (recorded === undefined) throw new Error("expected a recorded request");
    const u = new URL(stub.url + recorded.path);
    expect(u.searchParams.get("isSection")).toBe("true");
    expect(u.searchParams.get("type")).toBe("minutes");
  });

  it("throws on non-200 with the meetingId + itemId in the error message", async () => {
    stub.setResponse({
      status: 500,
      body: "iis error",
      contentType: "text/html",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await expect(
      client.getAgendaItemDetail({
        meetingId: 5186,
        itemId: 141017,
        isSection: false,
        instanceCode: "ZA",
        doctype: 1,
      }),
    ).rejects.toThrow(
      /OnBase ViewMeetingAgendaItem failed for meetingId=5186 itemId=141017 \(500\)/,
    );
  });

  it("surfaces the 200 not-found body as a not_found result rather than throwing", async () => {
    stub.setResponse({
      status: 200,
      body: '\r\nItem not found<div class="backToMeetingContent">\r\n\t<a href="#">Back to Meeting Outline</a>\r\n</div>',
      contentType: "text/html",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    const result = await client.getAgendaItemDetail({
      meetingId: 5111,
      itemId: 140607,
      isSection: false,
      instanceCode: "Sust",
      doctype: 1,
    });
    expect(result.kind).toBe("not_found");
  });
});
