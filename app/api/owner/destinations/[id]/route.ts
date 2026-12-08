import { NextRequest, NextResponse } from "next/server";
import { getDestinationById, updateOwnerDestination } from "@/lib/data-service";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const { destination, source } = await getDestinationById(id, { includeHidden: true });
  if (!destination) {
    return NextResponse.json({ error: "Destination not found." }, { status: 404 });
  }
  return NextResponse.json({ destination, source }, { status: 200 });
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

    const result = await updateOwnerDestination(id, body);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { destination: result.destination, source: result.source },
      { status: 200 }
    );
  } catch (error) {
    console.error("PATCH /api/owner/destinations/[id] error:", error);
    return NextResponse.json({ error: "Unable to update destination." }, { status: 500 });
  }
}
