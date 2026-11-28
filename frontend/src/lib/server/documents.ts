import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

function plainLines(markdown: string): string[] {
  return markdown
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) =>
      line
        .replace(/^#{1,6}\s*/, "")
        .replace(/\[([^\]]+)]\(([^)]+)\)/g, "$1 ($2)")
        .replace(/!\[([^\]]*)]\([^)]+\)/g, "$1")
        .replace(/\*\*|__|`|~~/g, "")
        .trimEnd(),
    )
    .filter((line, index, lines) => line !== "" || (index > 0 && lines[index - 1] !== ""));
}

export async function docxBuffer(title: string, markdown: string): Promise<Uint8Array> {
  const lines = plainLines(markdown);
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
          ...lines.map((line) => new Paragraph({ text: line })),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

async function loadPdfFont(pdf: PDFDocument): Promise<PDFFont> {
  try {
    const bytes = await readFile(join(process.cwd(), "public", "fonts", "Inter-SemiBold.ttf"));
    pdf.registerFontkit(fontkit);
    return await pdf.embedFont(bytes, { subset: true });
  } catch {
    return pdf.embedFont(StandardFonts.Helvetica);
  }
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  if (!text) return [""];
  const words = text.split(/\s+/);
  const result: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width || !line) {
      line = candidate;
      continue;
    }
    result.push(line);
    line = word;
  }
  if (line) result.push(line);
  return result;
}

export async function pdfBuffer(title: string, markdown: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await loadPdfFont(pdf);
  const width = 595.28;
  const height = 841.89;
  const margin = 48;
  const bodySize = 10.5;
  const lineHeight = 15;
  let page = pdf.addPage([width, height]);
  let y = height - margin;
  let heading = true;

  const write = (text: string, size: number) => {
    if (y < margin + lineHeight) {
      page = pdf.addPage([width, height]);
      y = height - margin;
    }
    page.drawText(text, { x: margin, y, size, font, color: rgb(0.08, 0.09, 0.12) });
    y -= lineHeight;
  };

  write(title, 17);
  heading = false;
  for (const line of plainLines(markdown)) {
    const size = !heading && /^[-*]\s|^#{1,6}\s/.test(line) ? bodySize + 1 : bodySize;
    heading = false;
    for (const wrapped of wrap(line, font, size, width - margin * 2)) write(wrapped, size);
  }
  return pdf.save();
}

export async function deliveryFileBytes(name: string, title: string, markdown: string): Promise<Uint8Array> {
  if (name === "result.docx") return docxBuffer(title, markdown);
  if (name === "result.pdf") return pdfBuffer(title, markdown);
  const suffix = name.endsWith(".md") ? `\n\n${markdown}` : `\n\n${plainLines(markdown).join("\n")}`;
  return new TextEncoder().encode(`${title}${suffix}`);
}
