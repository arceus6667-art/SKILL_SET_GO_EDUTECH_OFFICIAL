export const academicMime = {
  pdf:"application/pdf", doc:"application/msword", docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  zip:"application/zip", png:"image/png", jpg:"image/jpeg", jpeg:"image/jpeg", webp:"image/webp", csv:"text/csv", json:"application/json",
} as const;
export const academicAccept = Object.keys(academicMime).map((extension) => "."+extension).join(",");
export function academicFileType(name: string) {
  const extension = name.split(".").at(-1)?.toLowerCase() as keyof typeof academicMime;
  return academicMime[extension] ?? null;
}
export function fileMatches(type: string, bytes: Uint8Array) {
  const starts = (...signature: number[]) => signature.every((v,index)=>bytes[index]===v);
  switch (type) {
    case "application/pdf": return starts(37,80,68,70,45);
    case "application/zip":
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document": return starts(80,75,3,4);
    case "application/msword": return starts(208,207,17,224,161,177,26,225);
    case "image/png": return starts(137,80,78,71,13,10,26,10);
    case "image/jpeg": return starts(255,216,255);
    case "image/webp": return starts(82,73,70,70) && [87,69,66,80].every((b,i)=>bytes[i+8]===b);
    case "text/csv":
    case "application/json":
      try {
        const text = new TextDecoder("utf-8",{fatal:true}).decode(bytes);
        if (text.includes("\0")) return false;
        if(type==="application/json") JSON.parse(text);
        return text.trim().length>0;
      } catch { return false; }
    default: return false;
  }
}
