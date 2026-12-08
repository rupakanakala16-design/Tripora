import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const LOCAL_UPLOAD_DIR = path.join(os.tmpdir(), "tripora-media-uploads");
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function detectImageExtensionFromBytes(buf: Uint8Array): "jpg" | "png" | "webp" | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "jpg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "png";
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export async function storeValidatedImage(input: {
  bytes: Uint8Array;
  declaredMimeType: string;
  folder: "destinations" | "packages" | "itinerary";
}): Promise<
  | { ok: true; url: string; storage: "supabase" | "local"; contentType: string }
  | { ok: false; status: number; error: string }
> {
  if (!ALLOWED_MIME_TYPES.has(input.declaredMimeType.toLowerCase())) {
    return {
      ok: false,
      status: 400,
      error: "Only JPEG, PNG, and WebP images are permitted.",
    };
  }

  if (input.bytes.byteLength === 0 || input.bytes.byteLength > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      status: 400,
      error: "Image size must be between 1 byte and 5 MB.",
    };
  }

  const verifiedExt = detectImageExtensionFromBytes(input.bytes);
  if (!verifiedExt) {
    return {
      ok: false,
      status: 400,
      error: "Uploaded file contents do not match a valid JPEG, PNG, or WebP image.",
    };
  }

  const contentType =
    verifiedExt === "jpg"
      ? "image/jpeg"
      : verifiedExt === "png"
        ? "image/png"
        : "image/webp";

  const filename = `${input.folder}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${verifiedExt}`;

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (supabaseUrl && serviceKey) {
    const objectPath = `${input.folder}/${filename}`;
    try {
      const uploadRes = await fetch(
        `${supabaseUrl}/storage/v1/object/tripora-media/${objectPath}`,
        {
          method: "POST",
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            "Content-Type": contentType,
            "x-upsert": "true",
          },
          body: Buffer.from(input.bytes),
        }
      );

      if (uploadRes.ok) {
        return {
          ok: true,
          url: `${supabaseUrl}/storage/v1/object/public/tripora-media/${objectPath}`,
          storage: "supabase",
          contentType,
        };
      }
    } catch {
      // Fall back safely to local media store if storage bucket is unavailable
    }
  }

  await fs.mkdir(LOCAL_UPLOAD_DIR, { recursive: true });
  const targetPath = path.join(LOCAL_UPLOAD_DIR, filename);
  await fs.writeFile(targetPath, Buffer.from(input.bytes));

  return {
    ok: true,
    url: `/api/media/${encodeURIComponent(filename)}`,
    storage: "local",
    contentType,
  };
}
