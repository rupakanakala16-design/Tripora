import { NextRequest, NextResponse } from "next/server";
import {
  cancelAuthorizedBooking,
  getAuthorizedBookingById,
} from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
};

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to access this booking." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const accessToken =
      searchParams.get("token") ||
      request.headers.get("x-booking-token") ||
      null;

    const result = await getAuthorizedBookingById({
      bookingId: id,
      visitorId: auth.visitorId,
      userId: auth.session.userId,
      accessToken,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { booking: result.booking, storage: result.storage },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("GET /api/bookings/[id] error:", error);
    return NextResponse.json({ error: "Unable to fetch booking details." }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    // Explicitly block any attempt by customers to alter prices, payment status, or confirm bookings
    if (
      "bookingStatus" in body ||
      "booking_status" in body ||
      "paymentStatus" in body ||
      "payment_status" in body ||
      "totalAmount" in body ||
      "total_amount" in body ||
      "priceSnapshot" in body ||
      body.action !== "cancel"
    ) {
      return NextResponse.json(
        {
          error:
            "Customers cannot directly modify booking prices, payment status, or confirmed status.",
        },
        { status: 403 }
      );
    }

    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to modify this booking." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const accessToken =
      searchParams.get("token") ||
      (typeof body.accessToken === "string" ? body.accessToken : null) ||
      request.headers.get("x-booking-token");

    const result = await cancelAuthorizedBooking({
      bookingId: id,
      visitorId: auth.visitorId,
      userId: auth.session.userId,
      accessToken,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { booking: result.booking },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("PATCH /api/bookings/[id] error:", error);
    return NextResponse.json({ error: "Unable to update booking." }, { status: 500 });
  }
}
