import { NextRequest, NextResponse } from "next/server";
import {
  createUnifiedBooking,
  getAuthorizedBookingById,
  listBookingsForVisitor,
} from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in to view your bookings." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const singleBookingId = (
      searchParams.get("bookingId") ||
      searchParams.get("id") ||
      ""
    ).trim();

    if (singleBookingId) {
      const accessToken =
        searchParams.get("token") ||
        request.headers.get("x-booking-token") ||
        null;
      const singleResult = await getAuthorizedBookingById({
        bookingId: singleBookingId,
        visitorId: auth.visitorId,
        userId: auth.session.authSource === "supabase" ? auth.session.userId : null,
        accessToken,
      });
      if (!singleResult.ok) {
        return NextResponse.json(
          { error: singleResult.error },
          { status: singleResult.status }
        );
      }
      return NextResponse.json(
        { booking: singleResult.booking, storage: singleResult.storage },
        { status: 200 }
      );
    }

    const { bookings, storage } = await listBookingsForVisitor(
      auth.visitorId,
      auth.session.authSource === "supabase" ? auth.session.userId : null
    );
    return NextResponse.json(
      { bookings, storage, authenticatedGuestSession: true },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/bookings error:", error);
    return NextResponse.json({ error: "Unable to load your bookings." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Please sign in to complete your booking." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const bookingType = body.bookingType;
    if (bookingType !== "fixed_package" && bookingType !== "custom_trip") {
      return NextResponse.json(
        { error: "Valid bookingType (fixed_package or custom_trip) is required." },
        { status: 400 }
      );
    }

    // Never trust client-submitted pricing or status fields
    if (
      "bookingStatus" in body ||
      "booking_status" in body ||
      "paymentStatus" in body ||
      "payment_status" in body ||
      "totalAmount" in body ||
      "total_amount" in body ||
      "priceSnapshot" in body
    ) {
      // Ignored on server; server always computes authoritative price and initial statuses
    }

    const result = await createUnifiedBooking({
      bookingType,
      visitorId: auth.visitorId,
      userId: auth.session.authSource === "supabase" ? auth.session.userId : null,
      idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : "",
      primaryContact: body.primaryContact,
      travellerCount: body.travellerCount,
      additionalTravellers: body.additionalTravellers,
      bookingNotes: body.bookingNotes,
      selectedAddonIds: body.selectedAddonIds,
      paymentPlan: body.paymentPlan === "advance" ? "advance" : "full",
      packageSlug: typeof body.packageSlug === "string" ? body.packageSlug : undefined,
      departureId: typeof body.departureId === "string" ? body.departureId : undefined,
      customReturnDate:
        typeof body.customReturnDate === "string" ? body.customReturnDate : undefined,
      customRequestId:
        typeof body.customRequestId === "string" ? body.customRequestId : undefined,
      quotationId: typeof body.quotationId === "string" ? body.quotationId : undefined,
      departureDate: typeof body.departureDate === "string" ? body.departureDate : undefined,
      returnDate: typeof body.returnDate === "string" ? body.returnDate : undefined,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          duplicateBookingId: result.duplicateBookingId,
        },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        booking: result.booking,
        accessToken: result.accessToken,
        storage: result.storage,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/bookings error:", error);
    return NextResponse.json({ error: "Unable to complete your booking request." }, { status: 500 });
  }
}
