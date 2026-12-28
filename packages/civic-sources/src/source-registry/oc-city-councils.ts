import type { RegisteredBody } from "./types/body.js";

import { OC_GRANICUS_ONBASE_COUNCILS } from "./oc-city-councils/granicus-onbase.js";
import { OC_HOSTED_PORTAL_COUNCILS } from "./oc-city-councils/hosted-portals.js";
import { OC_LEGISTAR_COUNCILS } from "./oc-city-councils/legistar.js";
import { OC_SINGLE_CITY_PLATFORM_COUNCILS } from "./oc-city-councils/single-city-platforms.js";

export const OC_CITY_COUNCIL_BODIES = [
  ...OC_LEGISTAR_COUNCILS,
  ...OC_GRANICUS_ONBASE_COUNCILS,
  ...OC_HOSTED_PORTAL_COUNCILS,
  ...OC_SINGLE_CITY_PLATFORM_COUNCILS,
] as const satisfies readonly RegisteredBody[];
