import {
  describe,
  expect,
  it,
} from "vitest";
import {
  formatErrorChain,
} from "@councilalerts/shared";
import {
  handlePublicDocumentPages,
} from "../../src/public-search/documents.js";
import type {
  PublicDocumentPagesParams,
} from "../../src/public-search-types.js";
import {
  NOT_SET,
  buildFakeHooks,
  makeDocument,
} from "./_harness.js";

describe("handlePublicDocumentPages", () => {
  it("returns document metadata and pages", async () => {
    const { hooks } = buildFakeHooks();
    const params: PublicDocumentPagesParams = {
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      offset: 0,
      limit: 10,
    };

    const response = await handlePublicDocumentPages(hooks, params);

    expect(response.document.id).toBe("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    expect(response.document.title).toBe("City Budget");
    expect(response.document.source).toBe("https://example.com/budget.pdf");
    expect(response.pages).toHaveLength(1);
    expect(response.pages[0]?.pageNumber).toBe(1);
    expect(response.total).toBe(1);
  });

  it("scopes to california tenant", async () => {
    const { hooks, calls } = buildFakeHooks();
    const params: PublicDocumentPagesParams = {
      documentId: "abc",
      offset: 0,
      limit: 10,
    };

    await handlePublicDocumentPages(hooks, params);

    const docCall = calls.find((c) => c.documentId !== undefined);
    expect(docCall?.documentId).toBe(params.documentId);
  });

  it("throws when document is not found", async () => {
    const { hooks } = buildFakeHooks({ document: NOT_SET });
    const params: PublicDocumentPagesParams = {
      documentId: "nonexistent",
      offset: 0,
      limit: 10,
    };

    await expect(handlePublicDocumentPages(hooks, params)).rejects.toThrow(
      "document not found",
    );
  });

  it("passes pagination to readDocumentPages", async () => {
    const { hooks, calls } = buildFakeHooks();
    const params: PublicDocumentPagesParams = {
      documentId: "abc",
      offset: 5,
      limit: 3,
    };

    await handlePublicDocumentPages(hooks, params);

    const pageCall = calls.find(
      (c) => c.documentId !== undefined && c.limit === 3,
    );
    expect(pageCall?.offset).toBe(5);
    expect(pageCall?.limit).toBe(3);
  });

  it("serves a document dated on the floor itself", async () => {
    const { hooks } = buildFakeHooks({
      document: makeDocument({ meetingDate: "2020-01-01" }),
    });
    const params: PublicDocumentPagesParams = {
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      offset: 0,
      limit: 10,
    };

    const response = await handlePublicDocumentPages(hooks, params);

    expect(response.document.meetingDate).toBe("2020-01-01");
  });

  it.each([
    ["dated the day before the floor", "2019-12-31"],
    ["dated long before it", "1998-07-28"],
    ["with no meeting date", null],
  ])("refuses a document %s without reading its pages", async (_label, meetingDate) => {
    const { hooks, calls } = buildFakeHooks({
      document: makeDocument({ meetingDate }),
    });
    const params: PublicDocumentPagesParams = {
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      offset: 0,
      limit: 10,
    };

    await expect(handlePublicDocumentPages(hooks, params)).rejects.toThrow(
      "document not found",
    );

    expect(calls.filter((c) => c.limit === 10)).toEqual([]);
  });

  it("refuses a superseded id whose successor is dated before the floor", async () => {

    const dead = "cccccccc-0000-0000-0000-000000000001";
    const successor = makeDocument({
      id: "cccccccc-0000-0000-0000-000000000002",
      meetingDate: "2016-06-14",
    });
    const { hooks } = buildFakeHooks({
      documentsById: new Map([[successor.id, successor]]),
      redirect: {
        documentId: dead,
        canonicalId: successor.id,
        deletedAt: "2026-08-12T00:00:00.000Z",
        reason: "duplicate collapse",
      },
    });
    const params: PublicDocumentPagesParams = {
      documentId: dead,
      offset: 0,
      limit: 10,
    };

    await expect(handlePublicDocumentPages(hooks, params)).rejects.toThrow(
      "document not found",
    );
  });

  it("refuses a document whose category the portal does not publish", async () => {
    const { hooks } = buildFakeHooks({
      document: makeDocument({ category: "research.metabolomics.pdf" }),
    });
    const params: PublicDocumentPagesParams = {
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      offset: 0,
      limit: 10,
    };

    await expect(handlePublicDocumentPages(hooks, params)).rejects.toThrow(
      "document not found",
    );
  });

  it("refuses a withheld category inside a published jurisdiction", async () => {

    const { hooks } = buildFakeHooks({
      document: makeDocument({ category: "irvine.council.memo" }),
    });
    const params: PublicDocumentPagesParams = {
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      offset: 0,
      limit: 10,
    };

    await expect(handlePublicDocumentPages(hooks, params)).rejects.toThrow(
      "document not found",
    );
  });

  it("refuses an UNREGISTERED category inside a published jurisdiction", async () => {

    const { hooks, calls } = buildFakeHooks({
      document: makeDocument({ category: "gardengrove.code.municipal" }),
    });
    const params: PublicDocumentPagesParams = {
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      offset: 0,
      limit: 10,
    };

    await expect(handlePublicDocumentPages(hooks, params)).rejects.toThrow(
      "document not found",
    );

    expect(calls.filter((c) => c.limit === 10)).toEqual([]);
  });

  it("does not read pages of a withheld document", async () => {

    const { hooks, calls } = buildFakeHooks({
      document: makeDocument({ category: "research.psilocybin.pdf" }),
    });
    const params: PublicDocumentPagesParams = {
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      offset: 0,
      limit: 10,
    };

    await expect(handlePublicDocumentPages(hooks, params)).rejects.toThrow(
      "document not found",
    );

    expect(calls.filter((c) => c.limit === 10)).toEqual([]);
  });

  it("reports withheld and absent identically (no existence oracle)", async () => {

    const withheld = buildFakeHooks({
      document: makeDocument({ category: "research.metabolomics.pdf" }),
    });
    const absent = buildFakeHooks({ document: NOT_SET });
    const params: PublicDocumentPagesParams = {
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      offset: 0,
      limit: 10,
    };

    const withheldError = await handlePublicDocumentPages(
      withheld.hooks,
      params,
    ).then(() => "resolved", formatErrorChain);
    const absentError = await handlePublicDocumentPages(
      absent.hooks,
      params,
    ).then(() => "resolved", formatErrorChain);

    expect(withheldError).toBe("document not found");
    expect(withheldError).toBe(absentError);
  });

  it("serves the successor when a shared link's id was superseded", async () => {

    const dead = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const alive = "11111111-2222-3333-4444-555555555555";
    const survivor = makeDocument({
      id: alive,
      title: "Surviving Attachment",
      category: "irvine.council.attachment",
    });
    const { hooks, calls } = buildFakeHooks({
      documentsById: new Map([[alive, survivor]]),
      redirect: {
        documentId: dead,
        canonicalId: alive,
        deletedAt: "2026-08-12T00:00:00.000Z",
        reason: "duplicate collapse",
      },
    });

    const response = await handlePublicDocumentPages(hooks, {
      documentId: dead,
      offset: 0,
      limit: 10,
    });

    expect(response.redirectedFrom).toBe(dead);
    expect(response.document.id).toBe(alive);

    expect(calls.filter((c) => c.limit === 10).map((c) => c.documentId)).toEqual([
      alive,
    ]);
  });

  it("leaves redirectedFrom undefined on an ordinary read", async () => {
    const { hooks } = buildFakeHooks();
    const response = await handlePublicDocumentPages(hooks, {
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      offset: 0,
      limit: 10,
    });
    expect(response.redirectedFrom).toBe(undefined);
  });

  it("refuses when the successor is in a withheld category", async () => {

    const dead = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const alive = "11111111-2222-3333-4444-555555555555";
    const { hooks, calls } = buildFakeHooks({
      documentsById: new Map([
        [alive, makeDocument({ id: alive, category: "research.psilocybin.pdf" })],
      ]),
      redirect: {
        documentId: dead,
        canonicalId: alive,
        deletedAt: "2026-08-12T00:00:00.000Z",
        reason: "duplicate collapse",
      },
    });

    await expect(
      handlePublicDocumentPages(hooks, { documentId: dead, offset: 0, limit: 10 }),
    ).rejects.toThrow("document not found");

    expect(calls.filter((c) => c.limit === 10)).toEqual([]);
  });

  it("refuses when the tombstone records no successor", async () => {
    const dead = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const { hooks } = buildFakeHooks({
      documentsById: new Map(),
      redirect: {
        documentId: dead,
        canonicalId: undefined,
        deletedAt: "2026-08-12T00:00:00.000Z",
        reason: "withdrawn",
      },
    });

    await expect(
      handlePublicDocumentPages(hooks, { documentId: dead, offset: 0, limit: 10 }),
    ).rejects.toThrow("document not found");
  });

  it("refuses when the successor id itself no longer resolves", async () => {

    const dead = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const { hooks } = buildFakeHooks({
      documentsById: new Map(),
      redirect: {
        documentId: dead,
        canonicalId: "11111111-2222-3333-4444-555555555555",
        deletedAt: "2026-08-12T00:00:00.000Z",
        reason: "duplicate collapse",
      },
    });

    await expect(
      handlePublicDocumentPages(hooks, { documentId: dead, offset: 0, limit: 10 }),
    ).rejects.toThrow("document not found");
  });

  it("reports a superseded-but-withheld id identically to an absent one", async () => {

    const dead = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const alive = "11111111-2222-3333-4444-555555555555";
    const withheldSuccessor = buildFakeHooks({
      documentsById: new Map([
        [alive, makeDocument({ id: alive, category: "research.metabolomics.pdf" })],
      ]),
      redirect: {
        documentId: dead,
        canonicalId: alive,
        deletedAt: "2026-08-12T00:00:00.000Z",
        reason: "duplicate collapse",
      },
    });
    const absent = buildFakeHooks({ documentsById: new Map() });
    const params: PublicDocumentPagesParams = {
      documentId: dead,
      offset: 0,
      limit: 10,
    };

    const supersededError = await handlePublicDocumentPages(
      withheldSuccessor.hooks,
      params,
    ).then(() => "resolved", formatErrorChain);
    const absentError = await handlePublicDocumentPages(
      absent.hooks,
      params,
    ).then(() => "resolved", formatErrorChain);

    expect(supersededError).toBe("document not found");
    expect(supersededError).toBe(absentError);
  });
});

