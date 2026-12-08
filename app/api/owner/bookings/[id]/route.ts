import { NextRequest, NextResponse } from "next/server";
import {
  getOwnerBookingDetails,
  performOwnerBookingAction,
} from "@/lib/booking-store";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const result = await getOwnerBookingDetails(id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(
      { booking: result.booking, source: result.source },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/owner/bookings/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to load owner booking dossier." },
      { status: 500 }
    );
  }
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

    const action = body.action;
    if (
      action !== "confirm" &&
      action !== "reject" &&
      action !== "cancel" &&
      action !== "update_notes"
    ) {
      return NextResponse.json(
        { error: "Valid action (confirm, reject, cancel, update_notes) is required." },
        { status: 400 }
      );
    }

    const result = await performOwnerBookingAction({
      bookingId: id,
      action,
      reason: typeof body.reason === "string" ? body.reason : undefined,
      internalNotes:
        typeof body.internalNotes === "string" ? body.internalNotes : undefined,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ booking: result.booking }, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/owner/bookings/[id] error:", error);
    return NextResponse.json({ error: "Unable to perform booking action." }, { status: 500 });
  }
}
