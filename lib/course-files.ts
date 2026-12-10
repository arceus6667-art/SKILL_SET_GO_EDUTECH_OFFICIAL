export function courseFileType(
  slot: string,
  name: string,
  size: number,
): string | null {
  if (
    !Number.isSafeInteger(size) ||
    size < 5 ||
    size > 50 * 1024 * 1024 ||
    name.length > 180 ||
    /[\x00-\x1f/\\]/.test(name)
  )
    return null;
  if (/^practical_[123]$/.test(slot))
    return /\.pbix$/i.test(name) ? "application/octet-stream" : null;
  if (!/^external_[12]$/.test(slot) || size > 10 * 1024 * 1024) return null;
  return /\.pdf$/i.test(name)
    ? "application/pdf"
    : /\.png$/i.test(name)
      ? "image/png"
      : /\.jpe?g$/i.test(name)
        ? "image/jpeg"
        : null;
}
export function validFileHeader(mime: string, bytes: Uint8Array): boolean {
  if (mime === "application/pdf")
    return new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  if (mime === "image/png")
    return [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b);
  if (mime === "image/jpeg")
    return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  return (
    mime === "application/octet-stream" &&
    bytes[0] === 80 &&
    bytes[1] === 75 &&
    bytes[2] === 3 &&
    bytes[3] === 4
  );
}
