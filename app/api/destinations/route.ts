import { NextRequest, NextResponse } from "next/server";
import { listDestinations } from "@/lib/data-service";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = (searchParams.get("q") || "").slice(0, 200);

    const { destinations, source } = await listDestinations(query);

    return NextResponse.json(
      {
        destinations,
        total: destinations.length,
        query: query.trim(),
        source,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/destinations error:", error);
    return NextResponse.json(
      { error: "Unable to load destinations right now. Please try again." },
      { status: 500 }
    );
  }
}
