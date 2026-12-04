import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { putFile, deleteFile, folderFor, MSG_TIMEOUT } from "@/lib/storage";

// Storage backend (KVM2 or Cloudinary) is chosen by STORAGE_DRIVER in
// src/lib/storage. This route only does auth + validation.

export const maxDuration = 300;
export const dynamic = "force-dynamic";

// ── Allowlists ─────────────────────────────────────────────────────────────
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
]);

const ALLOWED_EXTENSIONS = new Set([
  ".jpg", ".jpeg", ".png", ".webp", ".gif", ".pdf",
]);

// Roles that are permitted to upload patient documents / receipts.
const UPLOAD_ROLES = new Set([
  "super-admin", "admin", "sales", "reception",
  "surgery", "counsellor", "collab",
]);
// ──────────────────────────────────────────────────────────────────────────

function ext(filename = "") {
  return filename.slice(filename.lastIndexOf(".")).toLowerCase();
}

export async function POST(request) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const session = await getServerSession(authOptions);
  if (!session?.user || !UPLOAD_ROLES.has(session.user.role)) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 }
    );
  }
  // ─────────────────────────────────────────────────────────────────────────

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const section = formData.get("section");
    const patientId = formData.get("patientId");

    if (!file) {
      return NextResponse.json(
        { success: false, message: "No file provided" },
        { status: 400 }
      );
    }

    // ── MIME + extension validation ─────────────────────────────────────────
    const fileExt = ext(file.name);
    if (!ALLOWED_MIME_TYPES.has(file.type) || !ALLOWED_EXTENSIONS.has(fileExt)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "File type not allowed. Only JPEG, PNG, WebP, GIF, and PDF files are accepted.",
        },
        { status: 415 }
      );
    }
    // ───────────────────────────────────────────────────────────────────────

    const MAX_FILE_SIZE = 10 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        {
          success: false,
          message: `File size exceeds 10MB limit. Current size: ${(
            file.size /
            1024 /
            1024
          ).toFixed(2)}MB`,
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const { url, key } = await putFile({
      buffer,
      filename: file.name,
      mimeType: file.type,
      folder: folderFor({ patientId, section }),
    });

    // publicId is the Cloudinary public_id or the KVM storage key: callers
    // only use it as an id and to delete.
    return NextResponse.json({ success: true, filePath: url, publicId: key });
  } catch (error) {
    console.error("Upload API error:", error.message);

    let errorMessage = error.message || "Failed to upload file";
    if (error.message?.includes("timeout")) errorMessage = MSG_TIMEOUT;

    return NextResponse.json(
      {
        success: false,
        message: errorMessage,
        details: error.message,
      },
      { status: error.status || 500 }
    );
  }
}

export async function DELETE(request) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const session = await getServerSession(authOptions);
  if (!session?.user || !UPLOAD_ROLES.has(session.user.role)) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 }
    );
  }
  // ─────────────────────────────────────────────────────────────────────────

  try {
    const body = await request.json();
    // Callers send either an explicit publicId (Cloudinary id or KVM key) or
    // just the stored file URL. deleteFile routes by what the file is, not by
    // STORAGE_DRIVER, and keeps the ryan-clinic/ guard for both backends.
    const result = await deleteFile({
      key: body.publicId || undefined,
      url: body.publicId ? undefined : body.filePath,
      resourceType: body.resourceType,
    });

    console.log(
      `User ${session.user.email} deleted file: ${body.publicId || body.filePath} — ${result.notFound ? "not found" : "ok"}`
    );

    if (result.notFound) {
      return NextResponse.json({
        success: true,
        message: "File not found",
        alreadyDeleted: true,
      });
    }
    return NextResponse.json({
      success: true,
      message: "File deleted successfully",
    });
  } catch (error) {
    console.error("Delete API error:", error.message);

    if (error.status && error.status < 500) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.status }
      );
    }
    return NextResponse.json(
      {
        success: false,
        message: "Failed to delete file",
        details: error.message,
      },
      { status: 500 }
    );
  }
}
