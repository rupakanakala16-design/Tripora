import { NextRequest, NextResponse } from "next/server";
import { getOwnerCustomTripRequestById, markCustomTripUnderReview } from "@/lib/booking-store";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const result = await getOwnerCustomTripRequestById(id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ request: result.request, source: result.source }, { status: 200 });
  } catch (error) {
    console.error("GET /api/owner/custom-trips/[id] error:", error);
    return NextResponse.json({ error: "Unable to load custom trip dossier." }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const action = body && typeof body === "object" ? body.action : undefined;

    if (action !== "mark_under_review") {
      return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
    }

    const result = await markCustomTripUnderReview(id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ request: result.request }, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/owner/custom-trips/[id] error:", error);
    return NextResponse.json({ error: "Unable to update custom trip request." }, { status: 500 });
  }
}
