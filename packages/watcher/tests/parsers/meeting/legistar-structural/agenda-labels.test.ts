import { describe, expect, it } from "vitest";

import {
  extendsLabel,
  isLevelOrAbove,
  labelCounts,
  labelFamilies,
} from "../../../../src/parsers/meeting/legistar-structural/agenda-labels.js";

describe("labelFamilies", () => {
  it.each([
    ["3.", ["number:1"]],
    ["3.1", ["number:2"]],
    ["IV.", ["roman"]],
    ["I.", ["roman", "letter"]],
    ["B.", ["letter"]],
    ["L.", ["letter"]],
    ["(1)", ["paren"]],
    ["•", ["bullet"]],
    ["11D.", ["shape:9A"]],
    ["4A(1)", ["shape:9A(9)"]],
  ])("reads %s as %j", (label, families) => {
    expect(labelFamilies(label)).toEqual(families);
  });
});

describe("labelCounts", () => {
  it.each([
    ["3.", [{ family: "number:1", value: 3 }]],
    ["1.3", [{ family: "number:2", value: 3 }]],
    ["XIV.", [{ family: "roman", value: 14 }]],
    ["IX.", [{ family: "roman", value: 9 }]],
    ["XXVI.", [{ family: "roman", value: 26 }]],
    ["I.", [{ family: "roman", value: 1 }, { family: "letter", value: 9 }]],
    ["C.", [{ family: "letter", value: 3 }]],
    ["(1)", []],
    ["•", []],
  ])("counts %s at %j", (label, counts) => {
    expect(labelCounts(label)).toEqual(counts);
  });
});

describe("isLevelOrAbove", () => {
  it.each([
    ["B.", "A.", true],
    ["2.", "1.1", true],
    ["2.", "1.", true],
    ["1.1", "2.", false],
    ["1.", "II.", false],
    ["A.", "11.", false],
    ["•", "•", true],
  ])("reads %s against %s as %s", (label, other, expected) => {
    expect(isLevelOrAbove(label, other)).toBe(expected);
  });
});

describe("extendsLabel", () => {
  it.each([
    ["3.", "3.1", true],
    ["11.", "11D.", true],
    ["10.", "10A.", true],
    ["4A", "4A(1)", true],
    ["1.", "10.", false],
    ["3.", "3.", false],
    ["A.", "AB.", false],
  ])("reads %s over %s as %s", (parent, child, expected) => {
    expect(extendsLabel(parent, child)).toBe(expected);
  });
});
