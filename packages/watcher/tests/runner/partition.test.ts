import {
  describe,
  expect,
  it,
} from "vitest";
import { OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import {
  assertExhaustiveItemPartition,
  intersectResolvedItemKeys,
} from "../../src/runner/index.js";
import type {
  ParsedItem,
} from "../../src/parsers/registry.js";
import {
  ITEMS_ACTION_RESULTS_DECLARE_PARTITION,
} from "../../src/actions/types/index.js";

import { installRunnerFixture } from "./_harness.js";

installRunnerFixture();

describe("items-kind result partition proof", () => {
  it("the compile-time proof const is true (every variant declares the triple)", () => {

    expect(ITEMS_ACTION_RESULTS_DECLARE_PARTITION).toBe(true);
  });
});

describe("assertExhaustiveItemPartition", () => {
  const P_ITEM = (key: string): ParsedItem => ({
    key,
    title: key.toUpperCase(),
    url: "",
    publishedAt: "",
    metadata: {},
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });

  it("passes when every input lands in exactly one arm (succeeded/terminal/pending)", () => {
    assertExhaustiveItemPartition(
      "w1",
      {
        type: "extract_pdf",
        attempted: 3,
        succeeded: 1,
        jobIds: ["j1"],
        succeededItemKeys: ["a"],
        terminallyFailedItemKeys: ["b"],
        pendingItemKeys: [],
        ineligibleItemKeys: [],
        failures: [
          { itemKey: "b", itemTitle: "B", error: "404", terminal: true },
          { itemKey: "c", itemTitle: "C", error: "timeout", terminal: false },
        ],
      },
      [P_ITEM("a"), P_ITEM("b"), P_ITEM("c")],
    );
  });

  it("passes vacuously on zero input with empty arms (reconciliation-action shape)", () => {
    assertExhaustiveItemPartition(
      "w1",
      {
        type: "link_meeting_documents",
        attempted: 0,
        succeeded: 0,
        jobIds: [],
        succeededItemKeys: [],
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        failures: [],
        linkedAttachmentCount: 0,
        linkedAttachmentIds: [],
        linkedAgendaCount: 0,
        linkedAgendaIds: [],
        linkedMinutesCount: 0,
        linkedMinutesIds: [],
        linkedApprovedMinutesCount: 0,
        linkedApprovedMinutesIds: [],
        linkedHeldMinutesCount: 0,
        linkedHeldMinutesIds: [],
        linkedCategoryCount: 0,
        linkedCategoryDocumentIds: [],
        linkedRoleCategoryCount: 0,
        linkedRoleCategoryDocumentIds: [],
        unlinkedRoleCategoryCount: 0,
        unlinkedRoleCategoryDocumentIds: [],
      },
      [],
    );
  });

  it("throws naming the silent-skip class when an input item lands in NO arm", () => {
    expect(() =>
      assertExhaustiveItemPartition(
        "w1",
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 2,
          succeeded: 1,
          succeededItemKeys: ["a"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
        [P_ITEM("a"), P_ITEM("ghost")],
      ),
    ).toThrow(
      /action "transcribe_meeting" left input items in NO arm .* silent-skip class: ghost/,
    );
  });

  it("throws on phantom keys the input never contained", () => {
    expect(() =>
      assertExhaustiveItemPartition(
        "w1",
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 1,
          succeeded: 2,
          succeededItemKeys: ["a", "not-an-input"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
        [P_ITEM("a")],
      ),
    ).toThrow(/phantom keys.*not-an-input/);
  });

  it("throws when a key is reported both succeeded and terminally failed", () => {
    expect(() =>
      assertExhaustiveItemPartition(
        "w1",
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 1,
          succeeded: 1,
          succeededItemKeys: ["a"],
          terminallyFailedItemKeys: ["a"],
          pendingItemKeys: [],
          failures: [
            { itemKey: "a", itemTitle: "A", error: "x", terminal: true },
          ],
        },
        [P_ITEM("a")],
      ),
    ).toThrow(/BOTH succeeded and terminally failed: a/);
  });

  it("throws when a terminal failure entry is missing from terminallyFailedItemKeys", () => {
    expect(() =>
      assertExhaustiveItemPartition(
        "w1",
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 1,
          succeeded: 0,
          succeededItemKeys: [],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [
            { itemKey: "a", itemTitle: "A", error: "gone", terminal: true },
          ],
        },
        [P_ITEM("a")],
      ),
    ).toThrow(/failures marked terminal whose keys are missing from terminallyFailedItemKeys: a/);
  });

  it("passes a body-scoped failure (itemKey null) against a zero-item input", () => {

    assertExhaustiveItemPartition(
      "w-redrive",
      {
        type: "redrive_stranded_attachments",
        jobIds: [],
        attempted: 0,
        succeeded: 0,
        succeededItemKeys: [],
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        failures: [
          {
            itemKey: null,
            itemTitle: "redrive_stranded_attachments(irvine.council)",
            error: 'column "meeting_id" of relation "watcher_seen" does not exist',
            terminal: false,
          },
        ],
        reopenedMeetingCount: 0,
        reopenedMeetingIds: [],
        strandedAttachmentCount: 0,
        resubmittedAttachmentCount: 0,
      },
      [],
    );
  });

  it("still catches a phantom empty-string key, which is a real key and not the body-scoped sentinel", () => {

    expect(() =>
      assertExhaustiveItemPartition(
        "w1",
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 0,
          succeeded: 0,
          succeededItemKeys: [""],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
        [],
      ),
    ).toThrow(/reported keys that are not in its input \(phantom keys\)/);
  });

  it("throws when a body-scoped failure is also marked terminal", () => {

    expect(() =>
      assertExhaustiveItemPartition(
        "w-linker",
        {
          type: "link_meeting_documents",
          jobIds: [],
          attempted: 0,
          succeeded: 0,
          succeededItemKeys: [],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [
            {
              itemKey: null,
              itemTitle: "link_meeting_documents(irvine.council)",
              error: "body row deleted",
              terminal: true,
            },
          ],
          linkedAttachmentCount: 0,
          linkedAttachmentIds: [],
          linkedAgendaCount: 0,
          linkedAgendaIds: [],
          linkedMinutesCount: 0,
          linkedMinutesIds: [],
          linkedApprovedMinutesCount: 0,
          linkedApprovedMinutesIds: [],
          linkedHeldMinutesCount: 0,
          linkedHeldMinutesIds: [],
          linkedCategoryCount: 0,
          linkedCategoryDocumentIds: [],
          linkedRoleCategoryCount: 0,
          linkedRoleCategoryDocumentIds: [],
          unlinkedRoleCategoryCount: 0,
          unlinkedRoleCategoryDocumentIds: [],
        },
        [],
      ),
    ).toThrow(
      /reported 1 body-scoped failure\(s\) marked terminal.*link_meeting_documents\(irvine\.council\)/s,
    );
  });

  it("bounds the offending-key sample at five and reports the total", () => {
    const keys = ["k1", "k2", "k3", "k4", "k5", "k6", "k7"];
    expect(() =>
      assertExhaustiveItemPartition(
        "w1",
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 7,
          succeeded: 0,
          succeededItemKeys: [],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
        keys.map(P_ITEM),
      ),
    ).toThrow(/k1, k2, k3, k4, k5, … \(7 total\)/);
  });
});

describe("intersectResolvedItemKeys", () => {
  const ITEM_X: ParsedItem = {
    key: "x",
    title: "X",
    url: "",
    publishedAt: "",
    metadata: {},
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
  const ITEM_Y: ParsedItem = {
    key: "y",
    title: "Y",
    url: "",
    publishedAt: "",
    metadata: {},
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
  const ITEM_Z: ParsedItem = {
    key: "z",
    title: "Z",
    url: "",
    publishedAt: "",
    metadata: {},
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };

  it("returns every item key when actionResults is empty", () => {
    expect(intersectResolvedItemKeys([ITEM_X, ITEM_Y], [])).toEqual([
      "x",
      "y",
    ]);
  });

  it("returns the intersection across two action results (succeeded only)", () => {
    const result = intersectResolvedItemKeys(
      [ITEM_X, ITEM_Y, ITEM_Z],
      [
        {
          type: "extract_pdf",
          attempted: 3,
          succeeded: 2,
          jobIds: ["jx", "jy"],
          succeededItemKeys: ["x", "y"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          ineligibleItemKeys: [],
          failures: [
            { itemKey: "z", itemTitle: "Z", error: "err1", terminal: false },
          ],
        },
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 3,
          succeeded: 2,
          succeededItemKeys: ["y", "z"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
      ],
    );
    expect(result).toEqual(["y"]);
  });

  it(
    "treats terminal-failure items as resolved: union of succeeded " +
      "+ terminallyFailedItemKeys per action",
    () => {

      const result = intersectResolvedItemKeys(
        [ITEM_X, ITEM_Y, ITEM_Z],
        [
          {
            type: "extract_pdf",
            attempted: 3,
            succeeded: 1,
            jobIds: ["jx"],
            succeededItemKeys: ["x"],
            terminallyFailedItemKeys: ["y"],
            pendingItemKeys: [],
            ineligibleItemKeys: [],
            failures: [
              { itemKey: "y", itemTitle: "Y", error: "terminal", terminal: true },
              { itemKey: "z", itemTitle: "Z", error: "transient", terminal: false },
            ],
          },
          {
            type: "extract_pdf",
            attempted: 3,
            succeeded: 2,
            jobIds: ["second-y", "second-z"],
            succeededItemKeys: ["y", "z"],
            terminallyFailedItemKeys: ["x"],
            pendingItemKeys: [],
            ineligibleItemKeys: [],
            failures: [
              { itemKey: "x", itemTitle: "X", error: "terminal", terminal: true },
            ],
          },
        ],
      );
      expect(result).toEqual(["x", "y"]);
    },
  );

  it("preserves input order in the intersection", () => {
    const result = intersectResolvedItemKeys(
      [ITEM_Z, ITEM_X, ITEM_Y],
      [
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 3,
          succeeded: 3,
          succeededItemKeys: ["y", "z", "x"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [],
        },
      ],
    );
    expect(result).toEqual(["z", "x", "y"]);
  });

  it("returns empty when no item is resolved in every action", () => {
    const result = intersectResolvedItemKeys(
      [ITEM_X, ITEM_Y],
      [
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 2,
          succeeded: 1,
          succeededItemKeys: ["x"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [
            { itemKey: "y", itemTitle: "Y", error: "e1", terminal: false },
          ],
        },
        {
          type: "transcribe_meeting",
          jobIds: [],
          attempted: 2,
          succeeded: 1,
          succeededItemKeys: ["y"],
          terminallyFailedItemKeys: [],
          pendingItemKeys: [],
          failures: [
            { itemKey: "x", itemTitle: "X", error: "e2", terminal: false },
          ],
        },
      ],
    );
    expect(result).toEqual([]);
  });
});
