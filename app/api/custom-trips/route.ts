import { NextRequest, NextResponse } from "next/server";
import { createCustomTripRequest, listCustomTripRequests } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const { requests, source } = await listCustomTripRequests(auth.visitorId);
    return NextResponse.json({ requests, source }, { status: 200 });
  } catch (error) {
    console.error("GET /api/custom-trips error:", error);
    return NextResponse.json({ error: "Unable to load custom trip requests." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Please sign in to submit a custom trip request." },
        { status: 401 }
      );
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const result = await createCustomTripRequest({
      visitorId: auth.visitorId,
      destinationId: typeof body.destinationId === "string" ? body.destinationId : "",
      tripId: typeof body.tripId === "string" ? body.tripId : undefined,
      title: typeof body.title === "string" ? body.title : undefined,
      contactName: typeof body.contactName === "string" ? body.contactName : undefined,
      contactEmail: typeof body.contactEmail === "string" ? body.contactEmail : undefined,
      contactPhone: typeof body.contactPhone === "string" ? body.contactPhone : undefined,
      travelMood: typeof body.travelMood === "string" ? body.travelMood : undefined,
      preferredStartDate:
        typeof body.preferredStartDate === "string" ? body.preferredStartDate : undefined,
      preferredEndDate:
        typeof body.preferredEndDate === "string" ? body.preferredEndDate : undefined,
      daysCount: body.daysCount !== undefined ? Number(body.daysCount) : undefined,
      travelersCount: body.travelersCount !== undefined ? Number(body.travelersCount) : undefined,
      accommodationPreference:
        typeof body.accommodationPreference === "string" ? body.accommodationPreference : undefined,
      transportPreference:
        typeof body.transportPreference === "string" ? body.transportPreference : undefined,
      activitiesSummary:
        typeof body.activitiesSummary === "string" ? body.activitiesSummary : undefined,
      estimatedBudget:
        body.estimatedBudget !== undefined && body.estimatedBudget !== null && body.estimatedBudget !== ""
          ? Number(body.estimatedBudget)
          : null,
      specialNotes: typeof body.specialNotes === "string" ? body.specialNotes : undefined,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { request: result.request, source: result.source },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/custom-trips error:", error);
    return NextResponse.json({ error: "Unable to submit custom trip request." }, { status: 500 });
  }
}
