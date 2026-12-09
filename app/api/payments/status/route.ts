import { NextResponse } from "next/server";
import { isDemoPaymentModeAllowed } from "@/lib/booking-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const demoModeAllowed = isDemoPaymentModeAllowed();

  return NextResponse.json(
    {
      provider: "demo_mode",
      mode: "demo",
      demoGatewayActive: demoModeAllowed,
      demoModeAllowed,
      message:
        "Tripora Demo Payment Gateway is active (simulated transactions only — no real money charged).",
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
