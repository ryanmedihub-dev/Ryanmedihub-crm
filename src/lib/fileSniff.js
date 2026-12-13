/** Real type from magic bytes: "pdf" | "image" | null. Never trust the client's MIME type. */
export function sniffType(buf) {
  if (!buf || buf.length < 12) return null;
  const ascii = Buffer.from(buf.subarray(0, 12)).toString("latin1");
  if (ascii.startsWith("%PDF-")) return "pdf";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image"; // JPEG
  if (buf[0] === 0x89 && ascii.slice(1, 4) === "PNG") return "image";
  if (ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a")) return "image";
  if (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP") return "image";
  return null;
}
