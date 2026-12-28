import { HttpStatusError, type HttpResponse } from "@councilalerts/shared";
import { describe, expect, it } from "vitest";
import { jobServiceHeaders, readJobServiceRecord, requireJobServiceOk } from "../../src/clients/job-service.js";

const CALL = "doc-extract-api POST /jobs";

function answer(status: number, body: string): HttpResponse {
  return { status, headers: {}, setCookies: [], body, bytes: new TextEncoder().encode(body), url: "http://doc-extract-api:8000/jobs" };
}

function refusalOf(call: () => unknown): HttpStatusError {
  try {
    call();
  } catch (error) {
    if (error instanceof HttpStatusError) {
      return error;
    }
    throw error;
  }
  throw new Error("the answer was accepted");
}

describe("jobServiceHeaders", () => {
  it("sends the key header, also for an empty key", () => {
    expect([jobServiceHeaders("secret"), jobServiceHeaders("")]).toEqual([{ "x-api-key": "secret" }, { "x-api-key": "" }]);
  });
});

describe("requireJobServiceOk", () => {
  it("hands a 200 back as it is", () => {
    const ok = answer(200, "{}");
    expect(requireJobServiceOk(ok, CALL)).toBe(ok);
  });

  it.each([201, 204, 400, 404, 500])("refuses %i, a success other than 200 included, with the service's own reason", (status) => {
    const refusal = refusalOf(() => requireJobServiceOk(answer(status, '{"error":"no"}'), CALL));
    expect([refusal.message, refusal.status, refusal.body]).toEqual([
      `doc-extract-api POST /jobs failed (${String(status)}): {"error":"no"}`,
      status,
      '{"error":"no"}',
    ]);
  });
});

describe("readJobServiceRecord", () => {
  it("parses the object of a 200", () => {
    expect(readJobServiceRecord(answer(200, '{"job_id":"j1"}'), CALL)).toEqual({ job_id: "j1" });
  });

  it("refuses the status before it reads the body", () => {
    expect(refusalOf(() => readJobServiceRecord(answer(502, "<html>"), CALL)).status).toBe(502);
  });

  it.each(["[]", "null", "7"])("refuses %s, which is no JSON object", (body) => {
    expect(() => readJobServiceRecord(answer(200, body), CALL)).toThrow("doc-extract-api POST /jobs returned non-object response");
  });

  it("refuses a body that is not JSON", () => {
    expect(() => readJobServiceRecord(answer(200, "<html>"), CALL)).toThrow(SyntaxError);
  });
});
