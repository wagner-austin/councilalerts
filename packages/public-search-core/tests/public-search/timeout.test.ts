import { describe, expect, it } from "vitest";
import { PORTAL_CANONICAL_ORIGIN, PORTAL_NAME } from "@councilalerts/shared";
import { STATEMENT_TIMEOUT_MESSAGE } from "../../src/archive-types.js";

import {
  PUBLIC_SEARCH_TIMEOUT_CODE,
  PublicSearchTimeoutError,
  encodePublicSearchTimeout,
  publicSearchTimeoutMessage,
  renderSearchTimeoutHtml,
  throwPublicSearchFailure,
} from "../../src/public-search/timeout.js";
import { _emitSearchTimeoutLog } from "../../src/public-search/latency.js";
import { buildFakeHooks } from "./_harness.js";

describe("publicSearchTimeoutMessage", () => {
  it("names the budget in whole seconds and what to try", () => {
    expect(publicSearchTimeoutMessage(20_000)).toBe(
      "This search took longer than 20 seconds and was stopped before it finished. " +
        "Fewer or more specific words usually help.",
    );
  });

  it("rounds a budget that is not a whole number of seconds", () => {
    expect(publicSearchTimeoutMessage(1_500)).toMatch(/^This search took longer than 2 seconds /);
  });
});

describe("PublicSearchTimeoutError", () => {
  it("carries the stable code, the budget and the message", () => {
    const error = new PublicSearchTimeoutError(20_000);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("PublicSearchTimeoutError");
    expect(error.code).toBe(PUBLIC_SEARCH_TIMEOUT_CODE);
    expect(error.code).toBe("PUBLIC_SEARCH_TIMEOUT");
    expect(error.budgetMs).toBe(20_000);
    expect(error.message).toBe(publicSearchTimeoutMessage(20_000));
  });

  it("encodes to the JSON body the route answers with", () => {
    expect(encodePublicSearchTimeout(new PublicSearchTimeoutError(5_000))).toStrictEqual({
      error: "PUBLIC_SEARCH_TIMEOUT",
      message: publicSearchTimeoutMessage(5_000),
      budgetMs: 5_000,
    });
  });
});

describe("throwPublicSearchFailure", () => {
  it("throws the typed timeout when the transaction reported Postgres's cancellation", () => {
    let thrown: unknown;
    try {
      throwPublicSearchFailure(`query failed: ${STATEMENT_TIMEOUT_MESSAGE}`, 20_000);
    } catch (error: unknown) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(PublicSearchTimeoutError);
    if (!(thrown instanceof PublicSearchTimeoutError)) {
      throw new Error("unreachable: asserted the timeout class");
    }
    expect(thrown.budgetMs).toBe(20_000);
  });

  it("throws every other failure verbatim, and not as a timeout", () => {
    let thrown: unknown;
    try {
      throwPublicSearchFailure('relation "documents" does not exist', 20_000);
    } catch (error: unknown) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(PublicSearchTimeoutError);
    if (!(thrown instanceof Error)) throw new Error("unreachable: asserted an Error");
    expect(thrown.message).toBe('relation "documents" does not exist');
  });
});

describe("renderSearchTimeoutHtml", () => {
  it("renders the shell with the sentence in place of results and the query escaped in its box", () => {
    const html = renderSearchTimeoutHtml(
      "<script>alert(1)</script> housing",
      new PublicSearchTimeoutError(20_000),
    );

    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain(`<title>Search timed out &mdash; ${PORTAL_NAME}</title>`);
    expect(html).toContain(`<p class="results-meta">${publicSearchTimeoutMessage(20_000)}</p>`);
    expect(html).toContain('value="&lt;script&gt;alert(1)&lt;/script&gt; housing"');
    expect(html).not.toContain("<script>");
    expect(html).toContain(
      `href="${PORTAL_CANONICAL_ORIGIN}/ai?q=${encodeURIComponent("<script>alert(1)</script> housing")}"`,
    );
    expect(html).toContain('<a href="/llms.txt">llms.txt</a>');
    expect(html).not.toContain("<article");
    expect(html).not.toMatch(/\d+ results? for/);
  });
});

describe("_emitSearchTimeoutLog", () => {
  it("logs a structured public_search_timeout JSON line without search terms", () => {
    const { hooks, logLines } = buildFakeHooks();

    _emitSearchTimeoutLog(hooks, {
      latencyMs: 20_012,
      budgetMs: 20_000,
    });

    expect(logLines).toHaveLength(1);
    const parsed: unknown = JSON.parse(logLines[0] ?? "");
    expect(parsed).toStrictEqual({
      event: "public_search_timeout",
      latency_ms: 20_012,
      budget_ms: 20_000,
    });
    expect(parsed).not.toHaveProperty("query");
  });
});
