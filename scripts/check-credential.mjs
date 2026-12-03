import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import ts from "typescript";
import { PDFDocument,PDFDict,PDFName } from "pdf-lib";

const require=createRequire(import.meta.url);
const source=await readFile(new URL("../lib/automation/pdf.ts",import.meta.url),"utf8");
const compiled=ts.transpileModule(source,{
 compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true,target:ts.ScriptTarget.ES2022},
}).outputText;
const exports={};
const importModule=(name)=>name==="server-only"?{}:name==="@/lib/site-config"?{siteUrl:"https://skillsetgoedu.in"}:require(name);
// Transpile and load only the local credential renderer. No network or provider calls.
new Function("exports","require",compiled)(exports,importModule);
const base=await PDFDocument.create();
base.addPage([841.89,595.28]).drawText("Approved sample background",{x:30,y:555,size:12});
const background=await base.save();
const layout=exports.parseLayout({orientation:"landscape",student_name:{x:80,y:480,size:24,width:610,align:"center"},
 document_number:{x:100,y:360,size:14},verification_qr:{x:680,y:35,size:108}});
const values={student_name:"An Example Candidate With a Long Legal Name ".repeat(3).trim(),document_number:"SSG-TEST-000000000001"};
const generated=await exports.renderCredential(background,"application/pdf",layout,values,"dac53fed-cb82-4193-b588-19082fcc5952");
const loaded=await PDFDocument.load(generated);
assert.equal(loaded.getPageCount(),1);
const page=loaded.getPage(0);
assert.ok(Math.abs(page.getWidth()-841.89)<0.01 && Math.abs(page.getHeight()-595.28)<0.01);
const graphic=page.node.Resources().lookupMaybe(PDFName.of("XObject"),PDFDict);
assert.ok(graphic && graphic.keys().length>=2,"PDF background and QR image are present");
await assert.rejects(exports.renderCredential(background,"application/pdf",{
 ...layout,verification_qr:{x:820,y:35,size:100},
},values),/layout/);
assert.throws(()=>exports.parseLayout({...layout,student_name:{x:50,y:20,size:3}}),/layout/);
console.log("Credential PDF dimensions, long name fitting, QR embedding and overflow rejection passed.");
