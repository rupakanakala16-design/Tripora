import { NextRequest, NextResponse } from "next/server";
import { getTravelPackageBySlug } from "@/lib/booking-store";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const { searchParams } = new URL(request.url);
    const wantsPreview = searchParams.get("preview") === "1";
    const isOwnerPreview = wantsPreview && Boolean(await verifyOwnerSession(request));

    const { pkg, source } = await getTravelPackageBySlug(slug, {
      includeUnpublished: isOwnerPreview,
    });
    if (!pkg) {
      return NextResponse.json({ error: "Travel package not found." }, { status: 404 });
    }
    return NextResponse.json({ pkg, source, isPreview: isOwnerPreview }, { status: 200 });
  } catch (error) {
    console.error("GET /api/packages/[slug] error:", error);
    return NextResponse.json({ error: "Unable to load travel package details." }, { status: 500 });
  }
}
