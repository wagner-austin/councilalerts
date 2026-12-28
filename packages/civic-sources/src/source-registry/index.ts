import type { RegisteredBody } from "./types/body.js";
import { IRVINE_BODIES } from "./irvine/index.js";
import { GARDENGROVE_BODIES } from "./gardengrove.js";
import { OC_CITY_COUNCIL_BODIES } from "./oc-city-councils.js";

export const SOURCE_REGISTRY = [
  ...IRVINE_BODIES,
  ...GARDENGROVE_BODIES,
  ...OC_CITY_COUNCIL_BODIES,
] as const satisfies readonly RegisteredBody[];
