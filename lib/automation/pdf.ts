import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { siteUrl } from "@/lib/site-config";

export const fields = ["student_name","student_id","internship_domain","batch_id","start_date","end_date","issued_on","document_number","verification_qr"] as const;
type Field = typeof fields[number];
type Position = { x:number; y:number; size:number; width?:number; align?:"left"|"center"|"right" };
export type Layout = Partial<Record<Field, Position>> & { orientation?: "portrait" | "landscape" };

export function parseLayout(raw: unknown): Layout {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("layout");
  const layout = raw as Layout;
  if (!layout.student_name || !layout.document_number || !layout.verification_qr) throw new Error("layout");
  if (layout.orientation && !["portrait","landscape"].includes(layout.orientation)) throw new Error("layout");
  for (const [field, value] of Object.entries(layout)) {
    if (field === "orientation") continue;
    if (!fields.includes(field as Field) || !value || typeof value !== "object") throw new Error("layout");
    const p = value as Position;
    const qr = field === "verification_qr";
    if (![p.x,p.y,p.size].every(Number.isFinite) || p.x < 0 || p.y < 0 || p.size < (qr?70:8) || p.size > (qr?200:72)
      || (p.width !== undefined && (!Number.isFinite(p.width) || p.width < 30))
      || (p.align && !["left","center","right"].includes(p.align))) throw new Error("layout");
  }
  return layout;
}

export async function renderCredential(background:Uint8Array,mime:string,layout:Layout,values:Record<string,unknown>,token?:string) {
  const file = await PDFDocument.create();
  const regular = await file.embedFont(StandardFonts.Helvetica);
  let page;
  if (mime === "application/pdf") {
    const source=await PDFDocument.load(background);
    if (source.getPageCount() !== 1) throw new Error("template_page_count");
    const first=source.getPage(0);
    const image=await file.embedPage(first);
    page=file.addPage([first.getWidth(),first.getHeight()]);
    page.drawPage(image);
  } else {
    const image=mime==="image/png"?await file.embedPng(background):await file.embedJpg(background);
    if (Math.min(image.width,image.height)<700) throw new Error("template_resolution");
    const wide=layout.orientation?layout.orientation==="landscape":image.width>image.height;
    page=file.addPage(wide?[841.89,595.28]:[595.28,841.89]);
    const factor=Math.min(page.getWidth()/image.width,page.getHeight()/image.height);
    const width=factor*image.width,height=factor*image.height;
    page.drawImage(image,{width,height,x:(page.getWidth()-width)/2,y:(page.getHeight()-height)/2});
  }
  for (const key of fields) {
    const point=layout[key];
    if (!point) continue;
    if (point.x>=page.getWidth() || point.y>=page.getHeight()) throw new Error("layout");
    if (key==="verification_qr") {
      if(point.x+point.size>page.getWidth()||point.y+point.size>page.getHeight())throw new Error("layout");
      const dest=token?new URL("/verify?token="+encodeURIComponent(token),siteUrl).href:"SKILL SET GO PREVIEW SAMPLE";
      const png=await QRCode.toBuffer(dest,{width:480,margin:4,errorCorrectionLevel:"M"});
      page.drawImage(await file.embedPng(png),{x:point.x,y:point.y,width:point.size,height:point.size});
      continue;
    }
    const label=String(values[key]??"").trim();
    if(!label)continue;
    const width=Math.min(point.width??(page.getWidth()-point.x),page.getWidth()-point.x);
    let size=point.size;
    if(regular.widthOfTextAtSize(label,size)>width)size=size*width/regular.widthOfTextAtSize(label,size);
    if(size<8||point.y+size>page.getHeight())throw new Error("text_does_not_fit");
    const actual=regular.widthOfTextAtSize(label,size);
    const x=point.x+(point.align==="right"?width-actual:point.align==="center"?(width-actual)/2:0);
    page.drawText(label,{x,y:point.y,size,font:regular,color:rgb(0.08,0.16,0.25)});
  }
  if(!token)page.drawText("SAMPLE - NOT AN ISSUED DOCUMENT",{x:18,y:18,size:13,font:regular,color:rgb(.7,.15,.13)});
  return file.save();
}
