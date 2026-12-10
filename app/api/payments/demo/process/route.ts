import { NextRequest, NextResponse } from "next/server";
import type {
  DemoPaymentMethodId,
  DemoPaymentOutcome,
  PaymentAttemptPlan,
} from "@/lib/booking-types";
import { processDemoPaymentForBooking } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

const FORBIDDEN_CREDENTIAL_FIELDS = [
  "cardNumber",
  "card_number",
  "pan",
  "cvv",
  "cvc",
  "upiPin",
  "upi_pin",
  "pin",
  "otp",
  "bankPassword",
  "bank_password",
  "password",
];

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to complete demo checkout." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    // Strict server-side pricing: reject client amount/balance tampering
    if (
      "amount" in body ||
      "amountInr" in body ||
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

    // Safety guard: never accept real card numbers, CVVs, UPI PINs, OTPs or bank credentials
    for (const key of FORBIDDEN_CREDENTIAL_FIELDS) {
      if (key in body) {
        return NextResponse.json(
          {
            error:
              "Demo mode never collects real card numbers, CVVs, UPI PINs, OTPs, or bank credentials.",
          },
          { status: 400 }
        );
      }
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

    const methodId = (
      typeof body.methodId === "string" ? body.methodId.trim() : ""
    ) as DemoPaymentMethodId;
    const methodDetail =
      typeof body.methodDetail === "string" ? body.methodDetail.trim() : undefined;

    const rawOutcome =
      typeof body.outcome === "string" ? body.outcome.trim().toLowerCase() : "";
    const outcome: DemoPaymentOutcome =
      rawOutcome === "failed"
        ? "failed"
        : rawOutcome === "pending"
          ? "pending"
          : rawOutcome === "user_dropped"
            ? "user_dropped"
            : "success";

    const failureReason =
      typeof body.failureReason === "string" ? body.failureReason.trim() : undefined;

    const { searchParams } = new URL(request.url);
    const accessToken =
      (typeof body.accessToken === "string" ? body.accessToken : null) ||
      searchParams.get("token") ||
      request.headers.get("x-booking-token") ||
      null;

    const result = await processDemoPaymentForBooking({
      bookingId,
      paymentPlan,
      methodId,
      methodDetail,
      outcome,
      failureReason,
      visitorId: auth.visitorId,
      userId: auth.session.userId,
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
        mode: "demo_mode",
        isDemo: true,
        booking: result.booking,
        payment: result.payment,
        descriptor: result.descriptor,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/payments/demo/process error:", error);
    return NextResponse.json(
      { error: "Unable to process demo payment simulation." },
      { status: 500 }
    );
  }
}
