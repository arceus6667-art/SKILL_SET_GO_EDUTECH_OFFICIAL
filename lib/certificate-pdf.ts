import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { create as createFont, type Font } from "fontkit";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
export type CourseCredential = {
  certificate_name: string;
  document_number: string;
  verification_token: string;
  issued_at: string;
  status: string;
  issuer: string;
  programme: string;
  estimated_hours: number;
};
const assets = path.join(process.cwd(), "assets/certificate");
const fonts = new Map<string, { file: string; font: Font }>();
function loadedFonts() {
  if (!fonts.size)
    for (const file of readdirSync(assets).filter((f) =>
      /\.(ttf|otf)$/.test(f),
    )) {
      const full = path.join(assets, file);
      fonts.set(file, {
        file: full,
        font: createFont(readFileSync(full)) as Font,
      });
    }
  return [...fonts.values()];
}
function supports(font: Font, text: string) {
  return [...text]
    .filter((c) => !/[\s\p{Cf}]/u.test(c))
    .every((c) => font.hasGlyphForCodePoint(c.codePointAt(0)!));
}
export function credentialVerificationUrl(
  record: Pick<CourseCredential, "verification_token">,
  origin: string,
) {
  const url = new URL("/verify", origin);
  url.searchParams.set("token", record.verification_token);
  return url.href;
}
export function drawName(doc: PDFKit.PDFDocument, name: string) {
  const originalName = name;
  const firstLetter = [...name].find((c) => /\p{L}/u.test(c));
  if (firstLetter && /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(firstLetter))
    name = name.split(/(\s+)/).reverse().join("");
  doc.markContent("Span", { actual: originalName });
  const choices = loadedFonts(),
    font = choices.find((f) => supports(f.font, name));
  if (font) {
    doc.font(font.file);
    let size = 38;
    let lines: string[] = [];
    do {
      doc.fontSize(size);
      lines = [""];
      const parts = name.split(/(\s+)/);
      for (const part of parts) {
        const last = lines.length - 1;
        if (doc.widthOfString(lines[last] + part) <= 1080) lines[last] += part;
        else if (doc.widthOfString(part) <= 1080) lines.push(part.trimStart());
        else
          for (const { segment } of new Intl.Segmenter(undefined, {
            granularity: "grapheme",
          }).segment(part)) {
            const index = lines.length - 1;
            if (doc.widthOfString(lines[index] + segment) > 1080)
              lines.push(segment);
            else lines[index] += segment;
          }
      }
      if (lines.length * size * 1.45 <= 96) break;
      size--;
    } while (size >= 18);
    // Passing a whole line to font shaping preserves RTL word order and Indic clusters.
    lines.forEach((line, index) =>
      doc
        .fontSize(size)
        .fillColor("#14283F")
        .text(
          line,
          672 - doc.widthOfString(line) / 2,
          310 + index * size * 1.45,
          { lineBreak: false },
        ),
    );
    doc.endMarkedContent();
    return;
  }
  // Mixed-script names keep their original characters, using embedded font runs.
  const graphemes = [
    ...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name),
  ].map((x) => x.segment);
  const tokens = graphemes.map((text) => {
    const font = choices.find((f) => supports(f.font, text));
    if (!font)
      throw Error(
        "This name needs an additional certificate font. Contact staff; the saved name has not been altered.",
      );
    return { text, file: font.file };
  });
  let size = 34,
    lines: { text: string; file: string; width: number }[][] = [];
  do {
    lines = [[]];
    let width = 0;
    for (const token of tokens) {
      const w = doc.font(token.file).fontSize(size).widthOfString(token.text);
      if (width + w > 1080 && lines.at(-1)!.length) {
        lines.push([]);
        width = 0;
      }
      lines.at(-1)!.push({ ...token, width: w });
      width += w;
    }
    if (lines.length * size * 1.45 <= 96) break;
    size--;
  } while (size >= 18);
  for (let index = 0; index < lines.length; index++) {
    let x = 672 - lines[index].reduce((s, t) => s + t.width, 0) / 2;
    const runs: { text: string; file: string; width: number }[] = [];
    for (const token of lines[index]) {
      const last = runs.at(-1);
      if (last?.file === token.file) {
        last.text += token.text;
        last.width += token.width;
      } else runs.push({ ...token });
    }
    for (const run of runs) {
      doc
        .font(run.file)
        .fontSize(size)
        .fillColor("#14283F")
        .text(run.text, x, 310 + index * size * 1.45, { lineBreak: false });
      x += run.width;
    }
  }
  doc.endMarkedContent();
}
export async function createCourseCertificate(
  record: CourseCredential,
  origin: string,
  sample = false,
) {
  if (
    record.status !== "valid" ||
    record.estimated_hours !== 28 ||
    !record.certificate_name.trim()
  )
    throw Error("A valid issued course credential is required.");
  const verification = credentialVerificationUrl(record, origin),
    qr = await QRCode.toBuffer(verification, {
      type: "png",
      width: 600,
      margin: 2,
      errorCorrectionLevel: "M",
    });
  const doc = new PDFDocument({
    size: [1344, 756],
    margin: 0,
    info: {
      Title: "Power BI Applied Analytics — Certificate of Completion",
      Author: "Skill Set Go Edutech",
      Subject: "28 Estimated Learning Hours",
      CreationDate: new Date(record.issued_at),
      ModDate: new Date(record.issued_at),
    },
  });
  const chunks: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.rect(0, 0, 1344, 756).fill("#F5F7F5");
  doc.lineWidth(1.5).rect(30, 30, 1284, 696).stroke("#A7B83E");
  doc.rect(54, 54, 1236, 648).fill("#FFFFFF");
  doc.rect(54, 54, 8, 648).fill("#A7B83E");
  doc.image(path.join(assets, "logo.png"), 94, 83, { fit: [88, 88] });
  doc
    .font(path.join(assets, "heading.ttf"))
    .fontSize(25)
    .fillColor("#14283F")
    .text("Skill Set Go Edutech", 203, 104, { lineBreak: false });
  doc
    .font(path.join(assets, "body.ttf"))
    .fontSize(11)
    .fillColor("#4D673C")
    .text("PROFESSIONAL LEARNING", 205, 139, {
      characterSpacing: 2,
      lineBreak: false,
    });
  doc
    .font(path.join(assets, "body.ttf"))
    .fontSize(13)
    .fillColor("#506272")
    .text("CERTIFICATE OF COMPLETION", 120, 206, {
      width: 1104,
      align: "center",
      characterSpacing: 3,
    });
  doc
    .font(path.join(assets, "heading.ttf"))
    .fontSize(43)
    .fillColor("#14283F")
    .text("Power BI Applied Analytics", 120, 235, {
      width: 1104,
      align: "center",
    });
  doc
    .font(path.join(assets, "body.ttf"))
    .fontSize(13)
    .fillColor("#506272")
    .text("Awarded to", 120, 288, { width: 1104, align: "center" });
  drawName(doc, record.certificate_name);
  doc
    .font(path.join(assets, "body.ttf"))
    .fontSize(16)
    .fillColor("#506272")
    .text(
      "for successfully completing the external learning, practical assignments",
      150,
      423,
      { width: 1044, align: "center" },
    )
    .text("and final assessment requirements of this program.", 150, 447, {
      width: 1044,
      align: "center",
    });
  doc.roundedRect(444, 485, 456, 44, 9).fill("#EDF1EA");
  doc
    .fontSize(18)
    .fillColor("#14283F")
    .text("28 Estimated Learning Hours", 444, 495, {
      width: 456,
      align: "center",
    });
  doc
    .fontSize(11)
    .fillColor("#506272")
    .text("CERTIFICATE ID", 98, 563, { lineBreak: false });
  doc
    .fontSize(17)
    .fillColor("#14283F")
    .text(record.document_number, 98, 582, { lineBreak: false });
  const date = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "long",
    timeZone: "Asia/Kolkata",
  }).format(new Date(record.issued_at));
  doc
    .fontSize(12)
    .fillColor("#506272")
    .text("Issued " + date, 98, 612, { lineBreak: false });
  doc.image(qr, 1106, 541, { width: 114, height: 114 });
  doc
    .fontSize(10)
    .fillColor("#506272")
    .text("Scan to verify current status", 1051, 657, {
      width: 224,
      align: "center",
    });
  doc
    .fontSize(10)
    .fillColor("#506272")
    .text(
      "28 estimated learning hours · Skill Set Go Edutech learning programme",
      98,
      658,
      { width: 925 },
    );
  doc
    .fontSize(9)
    .text(
      "Digitally issued by Skill Set Go Edutech. Verify this credential at " +
        new URL("/verify", origin).href,
      98,
      680,
      { width: 1000, link: verification },
    );
  if (sample)
    doc
      .font(path.join(assets, "body.ttf"))
      .fontSize(12)
      .fillColor("#947337")
      .text("SAMPLE - NOT A LIVE CREDENTIAL", 770, 112, {
        width: 480,
        align: "right",
      });
  doc.end();
  return complete;
}
