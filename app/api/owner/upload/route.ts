import { NextRequest, NextResponse } from "next/server";
import { ownerAuthFailureResponse, verifyOwnerSession } from "@/lib/owner-auth";
import { storeValidatedImage } from "@/lib/upload-storage";

export async function POST(request: NextRequest) {
  if (!(await verifyOwnerSession(request))) {
    return ownerAuthFailureResponse(request);
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const folderRaw = formData.get("folder");
    const folder =
      folderRaw === "packages" || folderRaw === "itinerary" ? folderRaw : "destinations";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "An image file is required." }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await storeValidatedImage({
      bytes,
      declaredMimeType: file.type,
      folder,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { url: result.url, storage: result.storage, contentType: result.contentType },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/owner/upload error:", error);
    return NextResponse.json({ error: "Image upload failed." }, { status: 500 });
  }
}
