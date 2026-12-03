export const resourceCategories = {
  guide: "Guides", dataset: "Training data", book: "Reference books", documentation: "Technical documentation",
  tutorial: "Tutorials", lesson: "Recorded lessons", starter: "Starter projects", external: "External resources",
} as const;

export const submissionLabels: Record<string, string> = {
  draft: "Draft", submitted: "Submitted", resubmitted: "Resubmitted", under_review: "Under review",
  reviewed: "Reviewed", approved: "Approved", revision_required: "Revision required", rejected: "Rejected", withdrawn: "Withdrawn",
};

export const maxUploadBytes = 4194304;

export function validateWorkUrl(value: string, kind: string) {
  if (value.length > 700 || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (kind === "github" && (url.hostname !== "github.com" || url.pathname.split("/").filter(Boolean).length < 2)) return null;
    if (kind === "drive" && !["drive.google.com", "docs.google.com"].includes(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}

export function describeUpload(name: string, bytes: Uint8Array) {
  if (!name || name.length > 130 || /[\x00-\x1f\x7f/\\]/.test(name) || !bytes.length || bytes.length > maxUploadBytes) return null;
  const extension = name.split(".").at(-1)?.toLowerCase();
  const starts = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (extension === "pdf") return starts(37, 80, 68, 70, 45) ? { kind: "pdf", mime: "application/pdf" } : null;
  if (extension === "zip") return starts(80, 75, 3, 4) || starts(80, 75, 5, 6) ? { kind: "zip", mime: "application/zip" } : null;
  if (extension === "png") return starts(137, 80, 78, 71, 13, 10, 26, 10) ? { kind: "image", mime: "image/png" } : null;
  if (extension === "jpg" || extension === "jpeg") return starts(255, 216, 255) ? { kind: "image", mime: "image/jpeg" } : null;
  if (extension === "webp") return starts(82, 73, 70, 70) && [87, 69, 66, 80].every((byte, i) => bytes[i + 8] === byte) ? { kind: "image", mime: "image/webp" } : null;
  if (!extension || !/^(txt|py|js|jsx|ts|tsx|html|css|java|c|cpp|h|hpp|cs|go|rs|sql|json|md|ipynb|csv|yaml|yml|xml|sh|r)$/.test(extension) || bytes.includes(0)) return null;
  try { new TextDecoder("utf-8", { fatal: true }).decode(bytes); return { kind: "source", mime: "text/plain" }; } catch { return null; }
}
