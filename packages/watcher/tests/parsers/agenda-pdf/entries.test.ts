import { describe, expect, it } from "vitest";

import {
  callsToOrder,
  isAdjournment,
  isProceduralEntry,
  namesBusinessToFollow,
  openingEntry,
  opensSessionText,
} from "../../../src/parsers/agenda-pdf/entries.js";

describe("isAdjournment and isProceduralEntry", () => {
  it("knows the meeting's adjournment from one agency's", () => {
    expect(isAdjournment("ADJOURNMENT")).toBe(true);
    expect(isAdjournment("ADJOURN THE MEETING OF THE CITY COUNCIL")).toBe(true);
    expect(isAdjournment("Adjourn the Special Meeting")).toBe(true);
    expect(isAdjournment("ADJOURN THE SUCCESSOR AGENCY")).toBe(false);

    expect(["ADJOURN", "Adjourn.", "ADJOURN:"].map(isAdjournment)).toEqual([true, true, true]);
    expect(isAdjournment("ADJOURN TO CLOSED SESSION")).toBe(false);
  });

  it("knows the Brown Act's procedural entries", () => {
    expect(["CALL TO ORDER", "ROLL CALL", "PUBLIC COMMENT", "ORAL COMMUNICATIONS"].map(isProceduralEntry)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(["INVOCATION", "PLEDGE OF ALLEGIANCE", "SALUTE TO THE FLAG", "ADJOURN THE SUCCESSOR AGENCY"].map(isProceduralEntry)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(isProceduralEntry("CONSENT CALENDAR")).toBe(false);

    expect(["COUNCIL ROLL CALL", "Council Roll Call", "RESULTS OF THE ROLL CALL VOTE"].map(isProceduralEntry)).toEqual([true, true, false]);

    expect(["ADDITIONS/DELETIONS TO THE AGENDA:", "ADDITIONS / DELETIONS TO CLOSED SESSION:", "DELETIONS"].map(isProceduralEntry)).toEqual([
      true,
      true,
      false,
    ]);
  });
});

describe("callsToOrder", () => {
  it("knows a sentence calling the meeting to order, as Anaheim's special agendas print it", () => {
    expect(["Call to order the Anaheim City Council (Council Chamber).", "CALL TO ORDER"].map(callsToOrder)).toEqual([true, true]);
    expect(["The Mayor will call to order the meeting.", "Recess to closed session (Anaheim West Tower)."].map(callsToOrder)).toEqual([
      false,
      false,
    ]);
  });
});

describe("namesBusinessToFollow", () => {
  it("knows a notice's sentence saying its business follows, as Aliso Viejo's 2026-05-06 notice prints it", () => {
    const notice =
      "NOTICE IS HEREBY GIVEN that a Special Meeting of the City Council of the City of Aliso Viejo will take place on " +
      "the date and time listed above. The business to be transacted at the special meeting will be as follows:";
    expect(namesBusinessToFollow(notice)).toBe(true);

    expect(namesBusinessToFollow(`${notice} STUDY SESSION:`)).toBe(false);
    expect(namesBusinessToFollow("The members of the public may comment as follows:")).toBe(false);
  });

  it("knows the call of a special meeting naming the items listed below, as Laguna Beach's 2024-12-17 call prints it", () => {

    const call =
      "PLEASE TAKE NOTICE that the Mayor of the City of Laguna Beach has called a special meeting of the City Council to " +
      "take place at 5:30 p.m. on December 17, 2024, for the purpose of discussing and taking action on the items listed below.";
    expect(namesBusinessToFollow(call)).toBe(true);
    expect(namesBusinessToFollow(`${call} No other business shall be considered`)).toBe(false);
  });
});

describe("openingEntry", () => {
  it("opens on the call to order when any entry prints one, and on the roll call when none does", () => {

    const alisoViejo = openingEntry(["SPECIAL MEETING NOTICE", "CALL TO ORDER: CONVENE SPECIAL MEETING", "ROLL CALL"]);

    const gardenGrove = openingEntry(["CITY OF GARDEN GROVE", "ROLL CALL", "PUBLIC COMMENTS"]);
    expect([alisoViejo.test("CALL TO ORDER: CONVENE SPECIAL MEETING"), alisoViejo.test("ROLL CALL")]).toEqual([true, false]);
    expect([gardenGrove.test("ROLL CALL"), gardenGrove.test("CITY OF GARDEN GROVE")]).toEqual([true, false]);
  });
});

describe("opensSessionText", () => {
  it("knows a call to order and a session named as a meeting from an item", () => {
    expect(
      ["CALL TO ORDER:", "REGULAR MEETING 6:30 P.M.:", "REGULAR MEETING & REGULAR JOINT MEETING 6:30 P.M.:", "ADJOURNED REGULAR MEETING"].map(
        opensSessionText,
      ),
    ).toEqual([true, true, true, true]);
    expect(["CONSENT CALENDAR:", "REPORT FROM CLOSED SESSION:", "PUBLIC HEARING ON THE REGULAR MEETING SCHEDULE"].map(opensSessionText)).toEqual([
      false,
      false,
      false,
    ]);
  });
});
