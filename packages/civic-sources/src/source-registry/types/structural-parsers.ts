import type { RegisteredBody } from "./body.js";

const STRUCTURAL_PARSER_SUFFIX = "_structural";

export function listFlatMeetingParserViolations(
  body: RegisteredBody,
): readonly string[] {
  const key = `${body.jurisdiction}.${body.body}`;
  const violations: string[] = [];
  for (const source of body.meetingSources ?? []) {
    if (source.sourceType.endsWith(STRUCTURAL_PARSER_SUFFIX)) {
      continue;
    }
    violations.push(
      `${key}: meeting source is bound to the flat parser ` +
        `'${source.sourceType}'. Meeting sources must use a per-platform ` +
        `structural parser ending in '${STRUCTURAL_PARSER_SUFFIX}'.`,
    );
  }
  return violations;
}

export function assertStructuralMeetingParsers(body: RegisteredBody): void {
  const violations = listFlatMeetingParserViolations(body);
  if (violations.length > 0) {
    throw new Error(
      `assertStructuralMeetingParsers: ${violations.join("\n")}`,
    );
  }
}

export const CALIFORNIA_PUBLIC_POOL_TENANT_ID =
  "00000000-0000-0000-00ca-000000000001";
