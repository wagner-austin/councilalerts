import {
  afterEach,
  beforeEach,
} from "vitest";
import {
  type HttpClient,
  type StubServer,
  createRealHttpClient,
  startStubServer,
} from "@councilalerts/shared";
import type { ParserContext } from "../../../src/parsers/registry.js";
import { buildParserContext } from "../../_test-hooks.js";

export function obpaContext(year = 1970, httpClient: HttpClient = createRealHttpClient()): ParserContext {
  return buildParserContext({ httpClient, nowMs: () => Date.UTC(year, 5, 15) });
}

export const OBPA_RESPONSE = Object.freeze({
  Data: [
    { ID: "enc-abc123", Name: "FINANCE COMMISSION - MEETING: 4/2/1990 - ITEM #6", Summary: "", Score: 100 },
    { ID: "enc-def456", Name: "FINANCE COMMISSION - MEETING: 6/4/1990 - ITEM #AGENDA", Summary: "", Score: 90 },
    { ID: "enc-nodate", Name: "SOME DOC WITHOUT DATE", Summary: "", Score: 50 },
  ],
});

export const OBPA_MINUTES_RESPONSE = Object.freeze({
  Data: [
    { ID: "enc-min-001", Name: "MEETING DATE: 10/15/1998", Summary: "", Score: 100 },
    { ID: "enc-min-002", Name: "MEETING DATE: 5/18/2006", Summary: "", Score: 99 },
    { ID: "enc-min-003", Name: "MEETING DATE: 12/3/1998", Summary: "", Score: 98 },
  ],
});

export let stub: StubServer;

export function installObpaFixture(): void {
  beforeEach(async () => {
    stub = await startStubServer();
  });

  afterEach(async () => {
    await stub.stop();
  });
}
