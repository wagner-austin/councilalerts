import type { RegisteredBody } from "../types/body.js";

export interface ReferenceTopic {

  readonly body: string;

  readonly notes: string;

  readonly description: string;
}

export function referenceBodies(jurisdiction: string, docType: string, topics: readonly ReferenceTopic[]): readonly RegisteredBody[] {
  return topics.map(({ body, notes, description }) => ({
    jurisdiction,
    ingestionTier: "full",
    body,
    notes,
    categories: [{ docType, description }],
  }));
}
