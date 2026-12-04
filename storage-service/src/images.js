import sharp from "sharp";

// type → allowed extensions + MIME types (image/jpg is a common alias).
export const TYPES = {
  jpeg: { exts: ["jpg", "jpeg"], mimes: ["image/jpeg", "image/jpg"], contentType: "image/jpeg" },
  png: { exts: ["png"], mimes: ["image/png"], contentType: "image/png" },
  webp: { exts: ["webp"], mimes: ["image/webp"], contentType: "image/webp" },
  gif: { exts: ["gif"], mimes: ["image/gif"], contentType: "image/gif" },
  pdf: { exts: ["pdf"], mimes: ["application/pdf"], contentType: "application/pdf" },
};

// Real type from magic bytes; never trust the client's MIME type.
export function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  const head = buf.toString("latin1", 0, 12);
  if (head.startsWith("GIF87a") || head.startsWith("GIF89a")) return "gif";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "webp";
  if (head.startsWith("%PDF-")) return "pdf";
  return null;
}

export const extMatches = (type, ext) => !!type && TYPES[type].exts.includes(ext);

// Cap at 2000px, same format, metadata stripped (sharp drops it unless asked).
// GIFs and PDFs pass through untouched (animated GIFs break in sharp).
export async function processImage(buf, type) {
  if (type === "gif" || type === "pdf") return buf;
  const img = sharp(buf);
  const meta = await img.metadata();
  let pipeline = img.rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true });
  if (type === "jpeg") pipeline = pipeline.jpeg({ quality: 80, mozjpeg: true });
  else if (type === "png") pipeline = pipeline.png({ compressionLevel: 9 });
  else pipeline = pipeline.webp({ quality: 80 });
  const out = await pipeline.toBuffer();
  const oversized = (meta.width ?? 0) > 2000 || (meta.height ?? 0) > 2000;
  const hasMeta = !!(meta.exif || meta.xmp || meta.iptc);
  // Keep the original only if it is smaller AND re-processing changed nothing
  // that matters (no resize needed, no EXIF/GPS to strip).
  return out.length > buf.length && !oversized && !hasMeta ? buf : out;
}
