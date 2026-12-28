export interface LabelCount {
  readonly family: string;
  readonly value: number;
}

const LETTER_BASE = 64;

export function labelFamilies(label: string): readonly string[] {
  const bare = label.replace(/\.$/, "");
  if (/^\d+(?:\.\d+)*$/.test(bare)) {
    return [`number:${String(bare.split(".").length)}`];
  }
  const families: string[] = [];
  if (/^[IVX]+$/i.test(bare)) {
    families.push("roman");
  }
  if (/^[A-Z]$/.test(bare)) {
    families.push("letter");
  }
  if (families.length > 0) {
    return families;
  }
  if (/^\(\d+\)$/.test(bare)) {
    return ["paren"];
  }
  if (/^[•●·]$/.test(bare)) {
    return ["bullet"];
  }
  return [`shape:${bare.replace(/\d+/g, "9").replace(/[A-Z]+/gi, "A")}`];
}

export function labelCounts(label: string): readonly LabelCount[] {
  const bare = label.replace(/\.$/, "");
  return labelFamilies(label).flatMap((family): readonly LabelCount[] => {
    if (family.startsWith("number:")) {
      return [{ family, value: Number(bare.slice(bare.lastIndexOf(".") + 1)) }];
    }
    if (family === "roman") {
      return [{ family, value: romanValue(bare.toUpperCase()) }];
    }
    return family === "letter" ? [{ family, value: bare.charCodeAt(0) - LETTER_BASE }] : [];
  });
}

function romanDigit(digit: string): number {
  if (digit === "I") {
    return 1;
  }
  return digit === "V" ? 5 : 10;
}

function romanValue(numeral: string): number {
  const digits = [...numeral].map(romanDigit);
  return digits.reduce((sum, digit, index) => {
    const next = digits[index + 1];
    return next !== undefined && digit < next ? sum - digit : sum + digit;
  }, 0);
}

function sharesFamily(a: string, b: string): boolean {
  const families = labelFamilies(a);
  return labelFamilies(b).some((family) => families.includes(family));
}

export function isLevelOrAbove(label: string, other: string): boolean {
  const depth = dottedDepth(label);
  const otherDepth = dottedDepth(other);
  return sharesFamily(label, other) || (depth !== null && otherDepth !== null && depth <= otherDepth);
}

function dottedDepth(label: string): number | null {
  const bare = label.replace(/\.$/, "");
  return /^\d+(?:\.\d+)*$/.test(bare) ? bare.split(".").length : null;
}

export function extendsLabel(parent: string, child: string): boolean {
  const p = parent.replace(/\.$/, "");
  const c = child.replace(/\.$/, "");
  return /\d/.test(p) && c.length > p.length && c.startsWith(p) && /^[.A-Z(]/.test(c.slice(p.length));
}
