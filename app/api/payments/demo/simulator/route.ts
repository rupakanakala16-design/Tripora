import { NextRequest, NextResponse } from "next/server";
import {
  getDemoSimulatorSessionPublicInfo,
  submitDemoSimulatorOutcome,
} from "@/lib/booking-store";
import type { DemoSimulatorStatus } from "@/lib/booking-types";

export const dynamic = "force-dynamic";

const FORBIDDEN_CREDENTIAL_FIELDS = [
  "cardNumber",
  "card_number",
  "pan",
  "cvv",
  "cvc",
  "upiPin",
  "upi_pin",
  "pin",
  "bankPassword",
  "bank_password",
  "password",
];

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const txnid = (searchParams.get("txnid") || "").trim();
    const sig = (searchParams.get("s") || searchParams.get("sig") || "").trim();
    const expMs = Number(searchParams.get("exp") || "0");

    const info = await getDemoSimulatorSessionPublicInfo({
      txnid,
      expMs,
      signature: sig,
    });

    if (!info.ok) {
      return NextResponse.json(
        { ok: false, code: info.code, error: info.error },
        { status: info.status }
      );
    }

    return NextResponse.json(info, { status: 200 });
  } catch (error) {
    console.error("GET /api/payments/demo/simulator error:", error);
    return NextResponse.json(
      { ok: false, error: "Unable to load demo payment simulator session." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Invalid JSON request body." }, { status: 400 });
    }

    // Strict security check: ignore/reject client-supplied financial overrides
    if (
      "amount" in body ||
      "amountInr" in body ||
      "bookingId" in body ||
      "totalAmount" in body ||
      "amountPaid" in body
    ) {
      return NextResponse.json(
        { ok: false, error: "Booking amount and ID are locked on the server." },
        { status: 403 }
      );
    }

    for (const key of FORBIDDEN_CREDENTIAL_FIELDS) {
      if (key in body) {
        return NextResponse.json(
          {
            ok: false,
            error: "Tripora Demo Simulator never collects card numbers, CVV, UPI PINs, or bank passwords.",
          },
          { status: 400 }
        );
      }
    }

    const txnid = typeof body.txnid === "string" ? body.txnid.trim() : "";
    const sig = typeof body.sig === "string" ? body.sig.trim() : "";
    const expMs = Number(body.expMs || 0);
    const otp = typeof body.otp === "string" ? body.otp.trim() : "";
    const simulatorStatus = (
      typeof body.simulatorStatus === "string"
        ? body.simulatorStatus.trim().toUpperCase()
        : ""
    ) as DemoSimulatorStatus;

    const result = await submitDemoSimulatorOutcome({
      txnid,
      expMs,
      signature: sig,
      otp,
      simulatorStatus,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("POST /api/payments/demo/simulator error:", error);
    return NextResponse.json(
      { ok: false, error: "Unable to process simulated payment response." },
      { status: 500 }
    );
  }
}
