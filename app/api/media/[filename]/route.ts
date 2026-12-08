import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { LOCAL_UPLOAD_DIR } from "@/lib/upload-storage";

const SAFE_FILENAME_RE = /^[a-z0-9_-]+\.(jpg|png|webp)$/i;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  try {
    const { filename } = await context.params;
    if (!SAFE_FILENAME_RE.test(filename)) {
      return NextResponse.json({ error: "Invalid media filename." }, { status: 400 });
    }

    const filePath = path.join(LOCAL_UPLOAD_DIR, filename);
    const bytes = await fs.readFile(filePath);
    const ext = filename.split(".").pop()?.toLowerCase();
    const contentType =
      ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: "Media file not found." }, { status: 404 });
  }
}
