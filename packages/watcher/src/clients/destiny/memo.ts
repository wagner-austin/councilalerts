import { AttachmentKind } from "@councilalerts/civic-sources";
import { cleanText, loadHtml } from "../html-dom.js";
import { requireMatchGroup } from "@councilalerts/shared";

export interface DestinyMemoFile {

  readonly href: string;

  readonly title: string;
}

export interface DestinyMemo {

  readonly printHref: string;

  readonly files: readonly DestinyMemoFile[];
}

const PRINT_LINK_SELECTOR = 'a[href*="print_ag_memo.cfm"]';

const PRINT_FORM_PATH = "/print_ag_memo.cfm";

const POPUP_PATH = /popupAttachments\('([^']+)'/;

export function classifyDestinyPrintForm(url: string): AttachmentKind {
  if (new URL(url).pathname !== PRINT_FORM_PATH) {
    throw new Error(`DESTINY_MEMO_MALFORMED: ${url} is not the memo print form ${PRINT_FORM_PATH}`);
  }
  return AttachmentKind.StaffReport;
}

export function parseDestinyMemo(html: string): DestinyMemo {
  const $ = loadHtml(html);
  const printHref = $(PRINT_LINK_SELECTOR).first().attr("href");
  if (printHref === undefined || printHref === "") {
    throw new Error("DESTINY_MEMO_MALFORMED: the page links no print_ag_memo.cfm print form");
  }
  return Object.freeze({ printHref, files: parseDestinyMemoFiles(html) });
}

export function parseDestinyMemoFiles(html: string): readonly DestinyMemoFile[] {
  const $ = loadHtml(html);
  return Object.freeze(
    $('a[onclick*="popupAttachments("]')
      .toArray()
      .map((link): DestinyMemoFile => {
        const onclick = String($(link).attr("onclick"));
        const path = POPUP_PATH.exec(onclick);
        if (path === null) {
          throw new Error(`DESTINY_MEMO_MALFORMED: attachment link "${onclick}" names no path`);
        }
        return { href: requireMatchGroup(path, 1), title: cleanText($(link)) };
      }),
  );
}
