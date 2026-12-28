import type {
  RegisteredBody,
} from "./body.js";
import type {
  RegisteredMeetingSource,
} from "./flood-control.js";

export function assertMeetingSourcesConsistent(
  body: RegisteredBody,
): void {
  const sources = body.meetingSources;
  if (sources === undefined) return;

  let primary: RegisteredMeetingSource | undefined;
  let index = 0;
  for (const entry of sources) {
    if (primary === undefined) {
      primary = entry;
      index += 1;
      continue;
    }
    if (entry.bodyName !== primary.bodyName) {
      throw new Error(
        `assertMeetingSourcesConsistent: ${body.jurisdiction}.${body.body} ` +
          `meetingSources[${String(index)}].bodyName=${JSON.stringify(entry.bodyName)} ` +
          `disagrees with meetingSources[0].bodyName=${JSON.stringify(primary.bodyName)}`,
      );
    }
    if (entry.bodyType !== primary.bodyType) {
      throw new Error(
        `assertMeetingSourcesConsistent: ${body.jurisdiction}.${body.body} ` +
          `meetingSources[${String(index)}].bodyType=${JSON.stringify(entry.bodyType)} ` +
          `disagrees with meetingSources[0].bodyType=${JSON.stringify(primary.bodyType)}`,
      );
    }
    index += 1;
  }
}

export function getPrimaryMeetingSource(
  body: RegisteredBody,
): RegisteredMeetingSource | undefined {
  return body.meetingSources?.[0];
}
