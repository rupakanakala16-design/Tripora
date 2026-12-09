import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import type { DemoPaymentMethodId, PaymentAttemptPlan } from "@/lib/booking-types";
import { createDemoGatewaySession } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";
import { resolveLanIpv4Host } from "@/lib/demo-gateway";

function resolveOriginsForQr(request: NextRequest): {
  browserOrigin: string;
  qrOrigin: string;
  lanDetected: boolean;
} {
  const fwdHost = request.headers.get("x-forwarded-host");
  const fwdProto = request.headers.get("x-forwarded-proto");
  let browserOrigin = request.nextUrl.origin;

  if (fwdHost && fwdProto) {
    const cleanProto = fwdProto.split(",")[0].trim();
    const cleanHost = fwdHost.split(",")[0].trim();
    if ((cleanProto === "http" || cleanProto === "https") && cleanHost) {
      browserOrigin = `${cleanProto}://${cleanHost}`;
    }
  }

  const configuredPublic = (process.env.NEXT_PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
  if (configuredPublic) {
    return { browserOrigin, qrOrigin: configuredPublic, lanDetected: false };
  }

  try {
    const parsed = new URL(browserOrigin);
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      const lanIp = resolveLanIpv4Host();
      if (lanIp) {
        const portPart = parsed.port ? `:${parsed.port}` : "";
        return {
          browserOrigin,
          qrOrigin: `${parsed.protocol}//${lanIp}${portPart}`,
          lanDetected: true,
        };
      }
    }
  } catch {
    // Fallback cleanly
  }

  return { browserOrigin, qrOrigin: browserOrigin, lanDetected: false };
}

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to start a demo payment session." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    // Strict security check: reject client amount/currency overrides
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

    const { searchParams } = new URL(request.url);
    const accessToken =
      (typeof body.accessToken === "string" ? body.accessToken : null) ||
      searchParams.get("token") ||
      request.headers.get("x-booking-token") ||
      null;

    const result = await createDemoGatewaySession({
      bookingId,
      paymentPlan,
      methodId,
      methodDetail,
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

    const { browserOrigin, qrOrigin, lanDetected } = resolveOriginsForQr(request);
    const browserSimulatorUrl = `${browserOrigin}${result.simulatorPath}`;
    const mobileQrUrl = `${qrOrigin}${result.simulatorPath}`;

    const qrDataUrl = await QRCode.toDataURL(mobileQrUrl, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 280,
      color: {
        dark: "#1E1028",
        light: "#FFFFFF",
      },
    });

    return NextResponse.json(
      {
        mode: "demo",
        txnid: result.txnid,
        expMs: result.expMs,
        expiresAtIso: result.expiresAtIso,
        sig: result.sig,
        simulatorPath: result.simulatorPath,
        browserSimulatorUrl,
        mobileQrUrl,
        lanDetected,
        qrDataUrl,
        amountInr: result.amountInr,
        totalAmount: result.totalAmount,
        amountPaid: result.amountPaid,
        remainingBalanceAfter: result.remainingBalanceAfter,
        paymentPlan: result.paymentPlan,
        advancePercent: result.advancePercent,
        bookingReference: result.bookingReference,
        tripTitle: result.tripTitle,
        methodId: result.methodId,
        payment: result.payment,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/payments/demo/create-session error:", error);
    return NextResponse.json(
      { error: "Unable to create Tripora Demo Payment Gateway session." },
      { status: 500 }
    );
  }
}
