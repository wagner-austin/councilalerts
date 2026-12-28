import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const START = "<!-- app asset versions -->";
const END = "<!-- end app asset versions -->";

export const APP_ASSET_PREFIX = "/app/";

export function versionedAppHtml(directory: string): string {
  const versions = new Map<string, string>();
  for (const name of readdirSync(directory).sort()) {
    if (!/\.(?:js|css)$/u.test(name)) continue;
    const text = readFileSync(join(directory, name), "utf8").replaceAll("\r\n", "\n");
    const hash = createHash("sha256").update(text).digest("hex").slice(0, 16);
    versions.set(`${APP_ASSET_PREFIX}${name}`, `${APP_ASSET_PREFIX}${name}?v=${hash}`);
  }
  const html = readFileSync(join(directory, "index.html"), "utf8").replaceAll("\r\n", "\n");
  const start = html.indexOf(START);
  const end = html.indexOf(END);
  if (start < 0 || end < start || html.indexOf(START, start + START.length) !== -1) {
    throw new Error("APP_ASSET_MARKERS: expected one ordered version block in index.html");
  }
  const imports = Object.fromEntries([...versions].filter(([name]) => name.endsWith(".js")));
  const block = `${START}\n    <script type="importmap">${JSON.stringify({ imports }, null, 2)}</script>\n    ${END}`;
  const withMap = html.slice(0, start) + block + html.slice(end + END.length);
  return withMap.replace(
    /(href|src)="(\/app\/[^"?]+\.(?:css|js))(?:\?[^"\s]*)?"/gu,
    (_match: string, attribute: string, name: string) => {
      const versioned = versions.get(name);
      if (versioned === undefined) throw new Error(`APP_ASSET_MISSING: ${name}`);
      return `${attribute}="${versioned}"`;
    },
  );
}
