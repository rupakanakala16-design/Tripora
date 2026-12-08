import { NextRequest, NextResponse } from "next/server";
import { getDestinationById, isValidSlugId } from "@/lib/data-service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!isValidSlugId(id)) {
      return NextResponse.json({ error: "Invalid destination ID format" }, { status: 400 });
    }

    const { destination, source } = await getDestinationById(id);
    if (!destination) {
      return NextResponse.json({ error: "Destination not found" }, { status: 404 });
    }

    return NextResponse.json({ destination, source }, { status: 200 });
  } catch (error) {
    console.error("GET /api/destinations/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to fetch destination details." },
      { status: 500 }
    );
  }
}
