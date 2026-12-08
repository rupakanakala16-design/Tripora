import { NextRequest, NextResponse } from "next/server";
import { processRazorpayWebhookEvent } from "@/lib/booking-store";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-razorpay-signature") || "";
    const eventIdHeader = request.headers.get("x-razorpay-event-id");

    if (!rawBody || !signature) {
      return NextResponse.json(
        { error: "Missing webhook payload or x-razorpay-signature header." },
        { status: 400 }
      );
    }

    const result = await processRazorpayWebhookEvent({
      rawBody,
      signature,
      eventIdHeader,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, ...(result.code ? { code: result.code } : {}) },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        duplicate: result.duplicate,
        eventKey: result.eventKey,
        eventType: result.eventType,
        processingStatus: result.processingStatus,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/payments/razorpay/webhook error:", error);
    return NextResponse.json(
      { error: "Unable to process Razorpay webhook event." },
      { status: 500 }
    );
  }
}
