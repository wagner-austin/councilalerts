import { afterEach, describe, expect, it } from "vitest";
import { OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import { SourceType } from "@councilalerts/shared";

import {
  getParser,
  listRegisteredParsers,
  registerParser,
  resetParserRegistry,
} from "../../src/parsers/registry.js";
import type {
  ItemsParserFn,
  RegisteredItemsParser,
} from "../../src/parsers/registry.js";

const fakeParser: ItemsParserFn = async () => [];

describe("parser registry", () => {
  afterEach(() => {
    resetParserRegistry();
  });

  it("registers and looks up an items-kind parser", () => {
    const registered: RegisteredItemsParser = { kind: "items", fn: fakeParser };
    registerParser(SourceType.YoutubeChannel, registered);
    expect(getParser(SourceType.YoutubeChannel)).toBe(registered);
  });

  it("throws for an unregistered source type", () => {
    expect(() => getParser(SourceType.OnbaseObpa)).toThrow("Unknown source type: onbase_obpa");
  });

  it("snapshots registered source types", () => {
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: fakeParser });
    registerParser(SourceType.OnbaseObpa, { kind: "items", fn: fakeParser });
    const snapshot = listRegisteredParsers();
    expect(snapshot).toEqual([SourceType.YoutubeChannel, SourceType.OnbaseObpa]);
    expect(Object.isFrozen(snapshot)).toBe(true);
  });

  it("resetParserRegistry clears all entries", () => {
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: fakeParser });
    resetParserRegistry();
    expect(listRegisteredParsers()).toEqual([]);
  });

  it("registering the same source type overwrites the previous parser", () => {
    const first: RegisteredItemsParser = { kind: "items", fn: fakeParser };
    const second: RegisteredItemsParser = {
      kind: "items",
      fn: async () => [
        {
          key: "k",
          title: "t",
          url: "u",
          publishedAt: "",
          metadata: {},
          downloadAccess: OPEN_DOWNLOAD_ACCESS,
        },
      ],
    };
    registerParser(SourceType.YoutubeChannel, first);
    registerParser(SourceType.YoutubeChannel, second);
    expect(getParser(SourceType.YoutubeChannel)).toBe(second);
  });
});
