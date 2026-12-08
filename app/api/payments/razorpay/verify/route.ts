import { NextRequest, NextResponse } from "next/server";
import { verifyRazorpayPaymentForBooking } from "@/lib/booking-store";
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
    const razorpayOrderId =
      typeof body.razorpay_order_id === "string"
        ? body.razorpay_order_id.trim()
        : typeof body.razorpayOrderId === "string"
          ? body.razorpayOrderId.trim()
          : "";
    const razorpayPaymentId =
      typeof body.razorpay_payment_id === "string"
        ? body.razorpay_payment_id.trim()
        : typeof body.razorpayPaymentId === "string"
          ? body.razorpayPaymentId.trim()
          : "";
    const razorpaySignature =
      typeof body.razorpay_signature === "string"
        ? body.razorpay_signature.trim()
        : typeof body.razorpaySignature === "string"
          ? body.razorpaySignature.trim()
          : "";

    if (!bookingId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json(
        { error: "Missing bookingId or Razorpay verification payload." },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const accessToken =
      (typeof body.accessToken === "string" ? body.accessToken : null) ||
      searchParams.get("token") ||
      request.headers.get("x-booking-token") ||
      null;
    const result = await verifyRazorpayPaymentForBooking({
      bookingId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      visitorId: auth.visitorId,
      accessToken,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, ...(result.code ? { code: result.code } : {}) },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        verified: true,
        idempotent: result.idempotent,
        booking: result.booking,
        payment: result.payment,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/payments/razorpay/verify error:", error);
    return NextResponse.json(
      { error: "Unable to verify Razorpay test payment." },
      { status: 500 }
    );
  }
}
