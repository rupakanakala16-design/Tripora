import { NextRequest, NextResponse } from "next/server";
import { createOwnerDestination, listDestinations } from "@/lib/data-service";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").slice(0, 120);
    const { destinations, source } = await listDestinations(q, { includeHidden: true });
    return NextResponse.json({ destinations, total: destinations.length, source }, { status: 200 });
  } catch (error) {
    console.error("GET /api/owner/destinations error:", error);
    return NextResponse.json({ error: "Unable to load destinations." }, { status: 500 });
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

    const result = await createOwnerDestination({
      id: typeof body.id === "string" ? body.id : undefined,
      name: typeof body.name === "string" ? body.name : "",
      region: typeof body.region === "string" ? body.region : "",
      location: typeof body.location === "string" ? body.location : undefined,
      description: typeof body.description === "string" ? body.description : "",
      coordinates: typeof body.coordinates === "string" ? body.coordinates : "—",
      elevation: typeof body.elevation === "string" ? body.elevation : "—",
      season: typeof body.season === "string" ? body.season : "Year-Round",
      image_url: typeof body.image_url === "string" ? body.image_url : "",
      category: typeof body.category === "string" ? body.category : undefined,
      attractions: Array.isArray(body.attractions) ? body.attractions : [],
      is_published: body.is_published,
      is_visible: body.is_visible,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { destination: result.destination, source: result.source },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/owner/destinations error:", error);
    return NextResponse.json({ error: "Unable to create destination." }, { status: 500 });
  }
}
