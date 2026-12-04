// Cloudinary driver — today's upload/destroy code moved out of
// src/app/api/upload/route.js unchanged. Kept for rollback
// (STORAGE_DRIVER=cloudinary) and for deleting legacy Cloudinary files.
import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/** → { url, key } where key is the Cloudinary public_id. */
export async function cloudinaryPut({ buffer, filename, folder }) {
  const isPDF = filename.toLowerCase().endsWith(".pdf");
  const resourceType = isPDF ? "raw" : "image";

  // Readable public_id so the asset is identifiable in the Cloudinary console
  // (upload_stream has no filename to derive one from). Deliberately WITHOUT
  // a .pdf extension: this account restricts PDF delivery, so Cloudinary
  // answers 401 for any asset it recognises as a PDF - signed URLs included.
  // PDFs are therefore read back through /api/files/pdf, which does not care
  // about the extension. Do not "fix" this by appending .pdf.
  const rawPublicId = isPDF
    ? `${filename
        .slice(0, filename.lastIndexOf("."))
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 80) || "document"}_${Date.now()}`
    : null;

  const uploadPromise = new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: resourceType,
        timeout: 120000,
        // Incoming transformation: the stored asset is capped and quality-
        // optimized server-side too, so an uncompressed client upload (or a
        // caller that skips prepareFileForUpload) still lands small.
        // `fetch_format` is deliberately absent: f_auto only works at
        // delivery, and a format-switched URL would make the saved file's
        // extension lie about its bytes.
        ...(resourceType === "image" && {
          quality: "auto:good",
          width: 2000,
          crop: "limit",
        }),
        ...(isPDF && { public_id: rawPublicId }),
      },
      (error, result) => {
        if (error) {
          console.error("Cloudinary upload error:", error);
          reject(error);
        } else {
          resolve(result);
        }
      }
    );

    uploadStream.end(buffer);
  });

  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(
      () => reject(new Error("Upload timeout after 2 minutes")),
      120000
    );
  });

  try {
    const result = await Promise.race([uploadPromise, timeoutPromise]);
    // No fl_attachment rewrite for PDFs: raw assets accept no transformations,
    // so that URL segment broke delivery. A raw .pdf already serves inline.
    return { url: result.secure_url, key: result.public_id };
  } catch (error) {
    if (error.http_code === 502) {
      const e = new Error("Cloudinary service temporarily unavailable. Please try again.");
      e.status = 502;
      throw e;
    }
    throw error;
  }
}

/** → { deleted, notFound } */
export async function cloudinaryDelete(publicId, resourceType) {
  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType || "image",
      timeout: 60000,
      invalidate: true,
    });
    if (result.result === "ok") return { deleted: true, notFound: false };
    if (result.result === "not found") return { deleted: false, notFound: true };
    throw new Error(`Unexpected result: ${result.result}`);
  } catch (error) {
    if (error.message && error.message.includes("not found")) {
      return { deleted: false, notFound: true };
    }
    throw error;
  }
}
