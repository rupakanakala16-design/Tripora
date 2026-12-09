import { NextRequest, NextResponse } from "next/server";
import { processCashfreeWebhookEvent } from "@/lib/booking-store";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-webhook-signature") || "";
    const timestamp = request.headers.get("x-webhook-timestamp") || "";

    if (!rawBody || !signature || !timestamp) {
      return NextResponse.json(
        {
          ok: false,
          error: "Missing webhook payload, x-webhook-signature, or x-webhook-timestamp header.",
        },
        { status: 400 }
      );
    }

    const result = await processCashfreeWebhookEvent({
      rawBody,
      signature,
      timestamp,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error, ...(result.code ? { code: result.code } : {}) },
        { status: result.status }
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("POST /api/payments/cashfree/webhook error:", error);
    return NextResponse.json(
      { ok: false, error: "Unable to process Cashfree webhook event." },
      { status: 500 }
    );
  }
}
