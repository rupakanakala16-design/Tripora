import { NextRequest, NextResponse } from "next/server";
import type { PaymentAttemptPlan } from "@/lib/booking-types";
import { createRazorpayOrderForBooking } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to create a payment order." },
        { status: 401 }
      );
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    if (
      "amount" in body ||
      "amountPaise" in body ||
      "totalAmount" in body ||
      "amountPaid" in body ||
      "remainingBalance" in body ||
      "currency" in body
    ) {
      return NextResponse.json(
        { error: "Payable amount and currency are calculated strictly on the server." },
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

    const { searchParams } = new URL(request.url);
    const accessToken =
      (typeof body.accessToken === "string" ? body.accessToken : null) ||
      searchParams.get("token") ||
      request.headers.get("x-booking-token") ||
      null;
    const result = await createRazorpayOrderForBooking({
      bookingId,
      paymentPlan,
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
        mode: "test",
        keyId: result.keyId,
        orderId: result.orderId,
        amountPaise: result.amountPaise,
        amountInr: result.amountInr,
        totalAmount: result.totalAmount,
        amountPaid: result.amountPaid,
        remainingBalanceAfter: result.remainingBalanceAfter,
        paymentPlan: result.paymentPlan,
        advancePercent: result.advancePercent,
        currency: result.currency,
        bookingReference: result.bookingReference,
        tripTitle: result.tripTitle,
        prefill: result.prefill,
        payment: result.payment,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/payments/razorpay/create-order error:", error);
    return NextResponse.json(
      { error: "Unable to initiate Razorpay test payment order." },
      { status: 500 }
    );
  }
}
