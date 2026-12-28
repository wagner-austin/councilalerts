import { requireString } from "../types.js";

export interface ActionBody {
  readonly jurisdiction: string;
  readonly bodySlug: string;
}

export function requireActionBody(actionConfig: Readonly<Record<string, unknown>>): ActionBody {
  return {
    jurisdiction: requireString(actionConfig["jurisdiction"], "actionConfig.jurisdiction"),
    bodySlug: requireString(actionConfig["bodySlug"], "actionConfig.bodySlug"),
  };
}
