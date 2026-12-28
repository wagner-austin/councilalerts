import type { RegisteredBody } from "../types/body.js";
import { IRVINE_COUNCIL_BODIES } from "./council.js";

export const IRVINE_BODIES: readonly RegisteredBody[] = [
  ...IRVINE_COUNCIL_BODIES,
];
