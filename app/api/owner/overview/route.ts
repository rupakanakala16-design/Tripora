import { NextRequest, NextResponse } from "next/server";
import { getOwnerDashboardOverview } from "@/lib/booking-store";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  try {
    const overview = await getOwnerDashboardOverview();
    return NextResponse.json(overview, { status: 200 });
  } catch (error) {
    console.error("GET /api/owner/overview error:", error);
    return NextResponse.json(
      { error: "Unable to load owner dashboard metrics." },
      { status: 500 }
    );
  }
}
