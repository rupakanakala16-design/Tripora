import { NextRequest, NextResponse } from "next/server";
import { listAllCustomRequestsForOwner } from "@/lib/booking-store";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const sortParam = searchParams.get("sort");
    const sort: "newest" | "oldest" | "travel_asc" =
      sortParam === "oldest" || sortParam === "travel_asc" ? sortParam : "newest";

    const { requests, source } = await listAllCustomRequestsForOwner({
      q: searchParams.get("q") || undefined,
      destination: searchParams.get("destination") || undefined,
      status: searchParams.get("status") || undefined,
      sort,
    });
    return NextResponse.json({ requests, source }, { status: 200 });
  } catch (error) {
    console.error("GET /api/owner/custom-trips error:", error);
    return NextResponse.json(
      { error: "Unable to load custom trip requests." },
      { status: 500 }
    );
  }
}
