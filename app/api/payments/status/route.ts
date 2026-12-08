import { NextResponse } from "next/server";
import { getRazorpayTestCredentials } from "@/lib/razorpay";
import { isDemoPaymentModeAllowed } from "@/lib/booking-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const rp = getRazorpayTestCredentials();
  const demoModeAllowed = isDemoPaymentModeAllowed();

  return NextResponse.json({
    provider: rp.ok ? "razorpay_test" : demoModeAllowed ? "demo_mode" : "unavailable",
    razorpayConfigured: rp.ok,
    demoModeAllowed,
    message: rp.ok
      ? "Razorpay Test Mode gateway is active."
      : demoModeAllowed
      ? "No live/test payment gateway configured. Running in Demo Checkout mode."
      : rp.error,
  });
}
