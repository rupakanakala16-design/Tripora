import { NextRequest, NextResponse } from "next/server";
import { recordRazorpayPaymentOutcomeForBooking } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to update payment outcome." },
        { status: 401 }
      );
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const bookingId = typeof body.bookingId === "string" ? body.bookingId.trim() : "";
    const razorpayOrderId =
      typeof body.razorpay_order_id === "string"
        ? body.razorpay_order_id.trim()
        : typeof body.razorpayOrderId === "string"
          ? body.razorpayOrderId.trim()
          : "";
    const outcome = body.outcome === "cancelled" ? "cancelled" : "failed";

    if (!bookingId || !razorpayOrderId) {
      return NextResponse.json(
        { error: "bookingId and razorpay_order_id are required." },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const accessToken =
      (typeof body.accessToken === "string" ? body.accessToken : null) ||
      searchParams.get("token") ||
      request.headers.get("x-booking-token") ||
      null;

    const result = await recordRazorpayPaymentOutcomeForBooking({
      bookingId,
      razorpayOrderId,
      razorpayPaymentId:
        typeof body.razorpay_payment_id === "string"
          ? body.razorpay_payment_id
          : typeof body.razorpayPaymentId === "string"
            ? body.razorpayPaymentId
            : undefined,
      outcome,
      failureCode: typeof body.failureCode === "string" ? body.failureCode : undefined,
      failureReason: typeof body.failureReason === "string" ? body.failureReason : undefined,
      visitorId: auth.visitorId,
      accessToken,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { booking: result.booking, payment: result.payment },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/payments/razorpay/fail error:", error);
    return NextResponse.json(
      { error: "Unable to record payment outcome." },
      { status: 500 }
    );
  }
}
