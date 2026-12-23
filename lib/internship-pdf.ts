import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import path from "node:path";
import { drawName } from "./certificate-pdf.ts";
import type { InternshipDocument } from "./internship-model.ts";
export async function createInternshipPdf(
  record: InternshipDocument,
  origin: string,
  dates: { start: string; end: string },
) {
  if (
    !record.template ||
    !record.recipient_display_name ||
    record.status === "revoked"
  )
    throw Error("Approved document template required.");
  const landscape = record.document_type === "internship_completion",
    width = landscape ? 1344 : 595.28,
    height = landscape ? 756 : 841.89,
    assets = path.join(process.cwd(), "assets/certificate");
  const doc = new PDFDocument({
      size: [width, height],
      margin: 0,
      info: {
        Title: record.title,
        Author: "Skill Set Go Edutech",
        CreationDate: new Date(record.issued_on + "T00:00:00+05:30"),
        ModDate: new Date(record.issued_on + "T00:00:00+05:30"),
      },
    }),
    chunks: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.rect(0, 0, width, height).fill("#F5F7F5");
  doc
    .rect(24, 24, width - 48, height - 48)
    .fill("#FFFFFF")
    .stroke("#A7B83E");
  doc.rect(24, 24, 6, height - 48).fill("#A7B83E");
  doc.image(path.join(assets, "logo.png"), landscape ? 90 : 50, 55, {
    fit: [65, 65],
  });
  doc
    .font(path.join(assets, "heading.ttf"))
    .fontSize(landscape ? 25 : 19)
    .fillColor("#14283F")
    .text("Skill Set Go Edutech", landscape ? 180 : 133, 72, {
      width: width - 220,
    });
  doc
    .font(path.join(assets, "body.ttf"))
    .fontSize(10)
    .fillColor("#506272")
    .text("LEARN. BUILD. PROVE.", landscape ? 182 : 134, 102);
  doc
    .font(path.join(assets, "heading.ttf"))
    .fontSize(landscape ? 40 : 28)
    .fillColor("#14283F")
    .text(record.title, 50, landscape ? 184 : 164, {
      width: width - 100,
      align: "center",
    });
  if (landscape) {
    drawName(doc, record.recipient_display_name);
  } else {
    doc.save().translate(-78, 76).scale(0.56);
    drawName(doc, record.recipient_display_name);
    doc.restore();
  }
  let body = record.template.body
    .replaceAll("{name}", record.recipient_display_name)
    .replaceAll("{domain}", record.programme_title)
    .replaceAll("{start}", dates.start)
    .replaceAll("{end}", dates.end);
  // The official Unicode name is drawn above using embedded script fonts. Body
  // placeholders use a neutral reference so non-Latin names never become boxes.
  body = body.replaceAll(
    record.recipient_display_name,
    "the learner named above",
  );
  const y = landscape ? 420 : 300,
    bodyWidth = width - (landscape ? 220 : 110),
    bodyHeight = landscape ? 118 : 300;
  doc.font(path.join(assets, "body.ttf"));
  let fontSize = landscape ? 16 : 12;
  while (
    fontSize > 8 &&
    doc.fontSize(fontSize).heightOfString(body, { width: bodyWidth }) >
      bodyHeight
  )
    fontSize--;
  if (
    doc.fontSize(fontSize).heightOfString(body, { width: bodyWidth }) >
    bodyHeight
  )
    throw Error(
      "Approved wording exceeds this template. Staff must shorten the text.",
    );
  doc
    .fillColor("#506272")
    .text(body, landscape ? 110 : 55, y, { width: bodyWidth, lineGap: 4 });
  doc
    .fontSize(landscape ? 14 : 11)
    .fillColor("#14283F")
    .text(
      record.template.signatory,
      landscape ? 110 : 55,
      landscape ? 563 : 646,
      { width: width - 250 },
    );
  doc
    .fontSize(10)
    .fillColor("#506272")
    .text(
      "Authorized signatory · digitally issued",
      landscape ? 110 : 55,
      landscape ? 590 : 677,
      { width: width - 180 },
    );
  const verify = new URL("/verify", origin);
  verify.searchParams.set("token", record.verification_token);
  const qr = await QRCode.toBuffer(verify.href, { width: 400, margin: 1 });
  doc.image(
    qr,
    width - (landscape ? 205 : 140),
    height - (landscape ? 196 : 177),
    { width: landscape ? 105 : 85 },
  );
  doc
    .fontSize(landscape ? 11 : 8)
    .text(record.document_number, landscape ? 110 : 55, height - 100, {
      width: width - 225,
    });
  doc
    .fontSize(10)
    .text(
      "Issued " + record.issued_on + " · " + record.programme_title,
      landscape ? 110 : 55,
      height - 79,
      { width: width - 225 },
    );
  doc
    .fontSize(8)
    .text(
      "Verify current status at " + new URL("/verify", origin).href,
      landscape ? 110 : 55,
      height - 57,
      { width: width - 140, link: verify.href },
    );
  doc.end();
  return complete;
}
