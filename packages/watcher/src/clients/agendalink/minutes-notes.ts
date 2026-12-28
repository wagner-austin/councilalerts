import { htmlToVisibleLines } from "@councilalerts/shared";
import { requireRecord } from "@councilalerts/shared";
import { requireArrayOf, requireString } from "@councilalerts/shared";
import { collapseWhitespace } from "../printed-text.js";

function childLines(children: readonly unknown[], field: string): readonly string[] {
  return children.flatMap((child, i) => treeLines(child, `${field}.children[${String(i)}]`));
}

function treeLines(node: unknown, field: string): readonly string[] {
  const n = requireRecord(node, field);
  if ("text" in n) {
    const text = collapseWhitespace(requireString(n["text"], `${field}.text`));
    return text === "" ? [] : [text];
  }
  const type = requireString(n["type"], `${field}.type`);
  const children = requireArrayOf(n["children"], `${field}.children`, (child: unknown) => child);
  switch (type) {
    case "p":
    case "lic": {

      const line = collapseWhitespace(childLines(children, field).join(" "));
      return line === "" ? [] : [line];
    }
    case "ul":
      return childLines(children, field);
    case "li":
      return childLines(children, field).map((line) => `- ${line}`);
    default:
      throw new Error(`AGENDALINK_MINUTES_NODE_UNKNOWN: ${field} is a "${type}" node`);
  }
}

export function agendaLinkNoteText(info: string, field: string): string {
  if (info.trim() === "") {
    return "";
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(info);
  } catch (error: unknown) {
    throw new Error(`AGENDALINK_MINUTES_NOTE_UNREADABLE: ${field} is not JSON`, { cause: error });
  }
  if (Array.isArray(parsed)) {
    return parsed.flatMap((node, i) => treeLines(node, `${field}[${String(i)}]`)).join("\n");
  }
  if (typeof parsed === "string") {

    return htmlToVisibleLines(parsed).join("\n");
  }
  throw new Error(`AGENDALINK_MINUTES_NOTE_UNREADABLE: ${field} parses to ${typeof parsed}, neither a tree nor HTML`);
}
