export interface TextPdfLine {

  readonly text: string;

  readonly link: string | null;
}

const TOP_BASELINE = 720;

const LINE_STEP = 24;

const FONT_SIZE = 12;

export function textPdf(lines: readonly TextPdfLine[]): Uint8Array {
  const baselines = lines.map((_, index) => TOP_BASELINE - index * LINE_STEP);
  const content = lines
    .map((line, index) => `BT /F1 ${String(FONT_SIZE)} Tf 72 ${String(baselines[index])} Td (${line.text}) Tj ET`)
    .join("\n");
  const links = lines.flatMap((line, index) =>
    line.link === null
      ? []
      : [`<< /Type /Annot /Subtype /Link /Rect [70 ${String((baselines[index] ?? 0) - 3)} 540 ${String((baselines[index] ?? 0) + FONT_SIZE)}] /Border [0 0 0] /A << /S /URI /URI (${line.link}) >> >>`],
  );
  const linkIds = links.map((_, index) => index + 6);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R /Annots [${linkIds.map((id) => `${String(id)} 0 R`).join(" ")}] >>`,
    `<< /Length ${String(content.length)} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    ...links,
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(body.length);
    body += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
  }
  const xref = body.length;
  const entries = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  body += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n${entries}`;
  body += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}
