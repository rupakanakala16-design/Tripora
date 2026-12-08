import { NextRequest, NextResponse } from "next/server";
import { listTravelPackages } from "@/lib/booking-store";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const destination = (searchParams.get("destination") || "").slice(0, 120);
    const { packages, source } = await listTravelPackages(destination);
    return NextResponse.json({ packages, total: packages.length, source }, { status: 200 });
  } catch (error) {
    console.error("GET /api/packages error:", error);
    return NextResponse.json({ error: "Unable to load travel packages." }, { status: 500 });
  }
}
