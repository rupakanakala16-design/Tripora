import { NextRequest, NextResponse } from "next/server";
import {
  getTravelPackageBySlug,
  updateOwnerTravelPackage,
} from "@/lib/booking-store";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const { pkg, source } = await getTravelPackageBySlug(id, { includeUnpublished: true });
  if (!pkg) {
    return NextResponse.json({ error: "Travel package not found." }, { status: 404 });
  }
  return NextResponse.json({ pkg, source }, { status: 200 });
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
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const result = await updateOwnerTravelPackage(id, body);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ pkg: result.pkg, source: result.source }, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/owner/packages/[id] error:", error);
    return NextResponse.json({ error: "Unable to update travel package." }, { status: 500 });
  }
}
