import { NextRequest, NextResponse } from "next/server";
import { getCustomTripRequestById } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const { id } = await context.params;
    const result = await getCustomTripRequestById(id, auth.visitorId);

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { request: result.request, source: result.source },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/custom-trips/[id] error:", error);
    return NextResponse.json({ error: "Unable to load custom trip details." }, { status: 500 });
  }
}
