import { NextRequest, NextResponse } from "next/server";
import { lookupBookingByReferenceAndEmail } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to look up bookings." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const bookingReference =
      typeof body.bookingReference === "string" ? body.bookingReference : "";
    const email = typeof body.email === "string" ? body.email : "";

    const result = await lookupBookingByReferenceAndEmail({
      bookingReference,
      email,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      {
        bookingId: result.booking.id,
        bookingReference: result.booking.booking_reference,
        accessToken: result.accessToken,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/bookings/lookup error:", error);
    return NextResponse.json({ error: "Unable to look up booking." }, { status: 500 });
  }
}
