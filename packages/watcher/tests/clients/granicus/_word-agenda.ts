import { buildZip } from "../../_zip-builder.js";

export const WORD_AGENDA_REPORT_PATH = "/MetaViewer.php?view_id=3&clip_id=530&meta_id=7";

export const WORD_AGENDA_HYPERLINK = '<w:hyperlink r:id="rId9"><w:r><w:t>Staff Report</w:t></w:r></w:hyperlink>';

export const WORD_AGENDA_FIELD =
  '<w:fldSimple w:instr=\' HYPERLINK "/MetaViewer.php?meta_id=7" \'><w:r><w:t>Staff Report</w:t></w:r></w:fldSimple>';

export function wordAgenda(link: string): Uint8Array {
  const encode = (xml: string): Uint8Array => new TextEncoder().encode(xml);
  const bold = (text: string): string => `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>${text}</w:t></w:r></w:p>`;
  const body = `${bold("CALL TO ORDER:")}${bold("CONSENT CALENDAR:")}<w:p>${link}</w:p>${bold("ADJOURNMENT:")}`;
  return buildZip(
    [
      {
        name: "word/document.xml",
        data: encode(
          '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
            `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}</w:body></w:document>`,
        ),
        stored: false,
      },
      {
        name: "word/_rels/document.xml.rels",
        data: encode(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            `<Relationship Id="rId9" Type="hyperlink" Target="${WORD_AGENDA_REPORT_PATH.replace(/&/g, "&amp;")}" TargetMode="External"/>` +
            "</Relationships>",
        ),
        stored: false,
      },
    ],
    "",
  ).bytes;
}
