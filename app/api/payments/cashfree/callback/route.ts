import { NextRequest, NextResponse } from "next/server";
import { verifyCashfreeOrderForBooking } from "@/lib/booking-store";

function resolvePublicOrigin(request: NextRequest): string {
  const fwdHost = request.headers.get("x-forwarded-host");
  const fwdProto = request.headers.get("x-forwarded-proto");
  if (fwdHost && fwdProto) {
    const cleanProto = fwdProto.split(",")[0].trim();
    const cleanHost = fwdHost.split(",")[0].trim();
    if ((cleanProto === "http" || cleanProto === "https") && cleanHost) {
      return `${cleanProto}://${cleanHost}`;
    }
  }
  return request.nextUrl.origin;
}

export async function GET(request: NextRequest) {
  const origin = resolvePublicOrigin(request);
  try {
    const { searchParams } = new URL(request.url);
    const orderId = (searchParams.get("order_id") || searchParams.get("orderId") || "").trim();
    const bookingIdHint = (searchParams.get("booking_id") || searchParams.get("bookingId") || "").trim();

    if (!orderId) {
      const url = new URL(
        bookingIdHint
          ? `/bookings/${encodeURIComponent(bookingIdHint)}/payment-failed`
          : "/bookings",
        origin
      );
      url.searchParams.set("reason", "Missing Cashfree order_id in redirect callback.");
      return NextResponse.redirect(url, 303);
    }

    const result = await verifyCashfreeOrderForBooking({
      orderId,
      bookingIdHint: bookingIdHint || undefined,
      requireOwnershipCheck: false,
    });

    if (!result.ok) {
      const targetUrl = new URL(
        result.bookingId
          ? `/bookings/${encodeURIComponent(result.bookingId)}/payment-failed`
          : "/bookings",
        origin
      );
      if (result.orderId) targetUrl.searchParams.set("orderId", result.orderId);
      targetUrl.searchParams.set("reason", result.error);
      return NextResponse.redirect(targetUrl, 303);
    }

    if (result.outcome === "success") {
      const successUrl = new URL(
        `/bookings/${encodeURIComponent(result.bookingId)}/payment-success`,
        origin
      );
      successUrl.searchParams.set("orderId", result.orderId);
      if (result.paymentId) successUrl.searchParams.set("paymentId", result.paymentId);
      if (result.paymentMethod) successUrl.searchParams.set("method", result.paymentMethod);
      return NextResponse.redirect(successUrl, 303);
    }

    const failUrl = new URL(
      `/bookings/${encodeURIComponent(result.bookingId)}/payment-failed`,
      origin
    );
    failUrl.searchParams.set("outcome", result.outcome);
    failUrl.searchParams.set("orderId", result.orderId);
    if (result.reason) failUrl.searchParams.set("reason", result.reason);
    return NextResponse.redirect(failUrl, 303);
  } catch (error) {
    console.error("GET /api/payments/cashfree/callback error:", error);
    const bookingsUrl = new URL("/bookings", origin);
    bookingsUrl.searchParams.set("paymentError", "Unable to verify Cashfree return callback.");
    return NextResponse.redirect(bookingsUrl, 303);
  }
}
