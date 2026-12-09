import { NextResponse } from "next/server";
import { getCashfreeSandboxCredentials } from "@/lib/cashfree";
import { isDemoPaymentModeAllowed } from "@/lib/booking-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const cf = getCashfreeSandboxCredentials();
  const demoModeAllowed = isDemoPaymentModeAllowed();

  return NextResponse.json({
    provider: cf.ok ? "cashfree_sandbox" : demoModeAllowed ? "demo_mode" : "unavailable",
    mode: cf.ok ? "sandbox" : demoModeAllowed ? "demo" : "unavailable",
    cashfreeConfigured: cf.ok,
    demoModeAllowed,
    message: cf.ok
      ? "Cashfree Payments Sandbox (TEST MODE) is active."
      : demoModeAllowed
      ? "Cashfree Sandbox keys not configured yet. Running in clearly labelled Demo Checkout mode."
      : cf.error,
  });
}
