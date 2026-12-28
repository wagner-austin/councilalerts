import { PROVOX_BASE_URL } from "./constants.js";

export function normaliseUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  if (trimmed.startsWith("/")) {
    return `${PROVOX_BASE_URL}${trimmed}`;
  }
  return `${PROVOX_BASE_URL}/${trimmed}`;
}

export function truncate(s: string, cap: number): string {
  if (s.length <= cap) return s;
  return `${s.slice(0, cap - 3)}...`;
}
