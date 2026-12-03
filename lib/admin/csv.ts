import "server-only";
import { uuid } from "./data";

export function csvField(value: unknown) {
  const field = String(value ?? "");
  const escaped = /^[\s]*[=+\-@]|^[\t\r\n]/.test(field) ? "'" + field : field;
  return '"' + escaped.replaceAll('"', '""') + '"';
}

function parse(text: string) {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let index=0; index < text.length; index++) {
    const c = text[index];
    if (c === '"') {
      if (quoted && text[index+1] === '"') { field += '"'; index++; }
      else if (quoted || !field) quoted = !quoted;
      else throw new Error("Invalid quote");
    } else if (!quoted && c === ",") { row.push(field); field = ""; }
    else if (!quoted && (c === "\n" || c === "\r")) {
      if (c === "\r" && text[index+1] === "\n") index++;
      row.push(field);
      if (row.some(Boolean)) rows.push(row);
      row = []; field = "";
    } else field += c;
  }
  if (quoted) throw new Error("Unterminated quote");
  row.push(field);
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export async function parseCandidateCsv(file: File) {
  if (file.size > 256000) throw new Error("CSV too large");
  const [header, ...rows] = parse((await file.text()).replace(/^\ufeff/, ""));
  const keys = header?.map((item) => item.trim().toLowerCase()) ?? [];
  if (!["name","email","domain_id"].every((item) => keys.includes(item)) || rows.length < 1 || rows.length > 100) throw new Error("Invalid CSV");
  return rows.map((row) => {
    const get = (key: string) => row[keys.indexOf(key)]?.trim() ?? "";
    const domain = uuid(get("domain_id"));
    if (!domain || row.length !== keys.length) throw new Error("Invalid row");
    return { name: get("name"), email: get("email"), domain, linkedin: get("linkedin"), motivation: get("motivation") };
  });
}
