import { NextRequest, NextResponse } from "next/server";
import { verifyCashfreeOrderForBooking } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to verify payment." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const bookingId = typeof body.bookingId === "string" ? body.bookingId.trim() : "";
    const orderId =
      typeof body.orderId === "string"
        ? body.orderId.trim()
        : typeof body.order_id === "string"
          ? body.order_id.trim()
          : "";

    if (!bookingId || !orderId) {
      return NextResponse.json(
        { error: "bookingId and orderId are required." },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const accessToken =
      (typeof body.accessToken === "string" ? body.accessToken : null) ||
      searchParams.get("token") ||
      request.headers.get("x-booking-token") ||
      null;

    const result = await verifyCashfreeOrderForBooking({
      orderId,
      bookingIdHint: bookingId,
      requireOwnershipCheck: true,
      visitorId: auth.visitorId,
      userId: auth.session.authSource === "supabase" ? auth.session.userId : null,
      accessToken,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, ...(result.code ? { code: result.code } : {}) },
        { status: result.status }
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("POST /api/payments/cashfree/verify error:", error);
    return NextResponse.json(
      { error: "Unable to verify Cashfree Sandbox payment." },
      { status: 500 }
    );
  }
}
