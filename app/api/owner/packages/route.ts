import { NextRequest, NextResponse } from "next/server";
import { createOwnerTravelPackage, listTravelPackages } from "@/lib/booking-store";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const dest = (searchParams.get("destination") || "").slice(0, 120);
    const { packages, source } = await listTravelPackages(dest, { includeUnpublished: true });
    return NextResponse.json({ packages, total: packages.length, source }, { status: 200 });
  } catch (error) {
    console.error("GET /api/owner/packages error:", error);
    return NextResponse.json({ error: "Unable to load packages." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const result = await createOwnerTravelPackage(body);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ pkg: result.pkg, source: result.source }, { status: 201 });
  } catch (error) {
    console.error("POST /api/owner/packages error:", error);
    return NextResponse.json({ error: "Unable to create travel package." }, { status: 500 });
  }
}
