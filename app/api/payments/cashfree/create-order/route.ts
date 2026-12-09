import { NextRequest, NextResponse } from "next/server";
import type { PaymentAttemptPlan } from "@/lib/booking-types";
import { createCashfreeOrderForBooking } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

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

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to create a Cashfree payment order." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    // Strict security check: reject client-submitted financial or credential overrides
    if (
      "amount" in body ||
      "order_amount" in body ||
      "orderAmount" in body ||
      "totalAmount" in body ||
      "amountPaid" in body ||
      "remainingBalance" in body ||
      "currency" in body ||
      "order_currency" in body ||
      "appId" in body ||
      "secretKey" in body
    ) {
      return NextResponse.json(
        { error: "Order amount and currency are calculated strictly on the server." },
        { status: 403 }
      );
    }

    const bookingId = typeof body.bookingId === "string" ? body.bookingId.trim() : "";
    if (!bookingId) {
      return NextResponse.json({ error: "Booking ID is required." }, { status: 400 });
    }

    const rawPlan =
      typeof body.paymentPlan === "string" ? body.paymentPlan.trim().toLowerCase() : "";
    const paymentPlan: PaymentAttemptPlan | undefined =
      rawPlan === "advance" || rawPlan === "full" || rawPlan === "remaining_balance"
        ? (rawPlan as PaymentAttemptPlan)
        : undefined;

    const paymentMethod =
      typeof body.paymentMethod === "string" ? body.paymentMethod.trim() : null;

    const { searchParams } = new URL(request.url);
    const accessToken =
      (typeof body.accessToken === "string" ? body.accessToken : null) ||
      searchParams.get("token") ||
      request.headers.get("x-booking-token") ||
      null;

    const origin = resolvePublicOrigin(request);
    const returnUrlBase = `${origin}/api/payments/cashfree/callback`;
    const notifyUrl = `${origin}/api/payments/cashfree/webhook`;

    const result = await createCashfreeOrderForBooking({
      bookingId,
      paymentPlan,
      paymentMethod,
      returnUrlBase,
      notifyUrl,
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

    return NextResponse.json(
      {
        mode: "sandbox",
        provider: "cashfree_sandbox",
        orderId: result.orderId,
        cfOrderId: result.cfOrderId,
        paymentSessionId: result.paymentSessionId,
        amountInr: result.amountInr,
        amountPaise: result.amountPaise,
        totalAmount: result.totalAmount,
        amountPaid: result.amountPaid,
        remainingBalanceAfter: result.remainingBalanceAfter,
        paymentPlan: result.paymentPlan,
        advancePercent: result.advancePercent,
        currency: result.currency,
        bookingReference: result.bookingReference,
        tripTitle: result.tripTitle,
        payment: result.payment,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/payments/cashfree/create-order error:", error);
    return NextResponse.json(
      { error: "Unable to create Cashfree Sandbox payment order." },
      { status: 500 }
    );
  }
}
