import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import type { DemoPaymentMethodId, PaymentAttemptPlan } from "@/lib/booking-types";
import { createDemoGatewaySession } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";
import { resolveLanIpv4Host } from "@/lib/demo-gateway";

export const dynamic = "force-dynamic";

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return (
    !normalized ||
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "0.0.0.0" ||
    normalized.endsWith(".localhost")
  );
}

function normalizeOrigin(raw: string, fallbackProto: "http" | "https" = "https"): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  const candidate =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `${fallbackProto}://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function isNonLoopbackOrigin(origin: string | null): origin is string {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return !isLoopbackHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function resolveOriginsForQr(request: NextRequest): {
  browserOrigin: string;
  qrOrigin: string;
  lanDetected: boolean;
} {
  const isVercelRuntime = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
  const fwdHost = request.headers.get("x-forwarded-host");
  const fwdProto = request.headers.get("x-forwarded-proto");
  const hostHeader = request.headers.get("host");

  let forwardedOrigin: string | null = null;
  if (fwdHost) {
    const cleanHost = fwdHost.split(",")[0].trim();
    const cleanProtoRaw = (fwdProto || (isVercelRuntime ? "https" : "https"))
      .split(",")[0]
      .trim()
      .toLowerCase();
    const cleanProto: "http" | "https" = cleanProtoRaw === "http" ? "http" : "https";
    forwardedOrigin = normalizeOrigin(`${cleanProto}://${cleanHost}`, cleanProto);
  } else if (hostHeader) {
    const cleanHost = hostHeader.split(",")[0].trim();
    const proto: "http" | "https" = isVercelRuntime
      ? "https"
      : request.nextUrl.protocol === "http:"
      ? "http"
      : "https";
    forwardedOrigin = normalizeOrigin(`${proto}://${cleanHost}`, proto);
  }

  const nextUrlOrigin = normalizeOrigin(request.nextUrl.origin, isVercelRuntime ? "https" : "http");
  const browserOrigin = forwardedOrigin || nextUrlOrigin || "";

  const envSiteUrl = normalizeOrigin(
    process.env.TRIPORA_PUBLIC_URL || process.env.NEXT_PUBLIC_SITE_URL || "",
    "https"
  );
  const vercelProdOrigin = normalizeOrigin(
    process.env.VERCEL_PROJECT_PRODUCTION_URL || "",
    "https"
  );
  const vercelDeployOrigin = normalizeOrigin(process.env.VERCEL_URL || "", "https");

  // Priority 1: Non-loopback configured public URL when provided
  // Priority 2: Request's public host/origin (exact Vercel custom domain or preview URL)
  // Priority 3: Vercel automatic HTTPS deployment/production domain env vars
  // Never pick localhost/127.0.0.1 in production or on Vercel.
  if (isNonLoopbackOrigin(forwardedOrigin)) {
    return {
      browserOrigin: forwardedOrigin,
      qrOrigin: forwardedOrigin,
      lanDetected: false,
    };
  }

  if (isNonLoopbackOrigin(nextUrlOrigin)) {
    return {
      browserOrigin: nextUrlOrigin,
      qrOrigin: nextUrlOrigin,
      lanDetected: false,
    };
  }

  if (isNonLoopbackOrigin(envSiteUrl)) {
    return {
      browserOrigin: isNonLoopbackOrigin(browserOrigin) ? browserOrigin : envSiteUrl,
      qrOrigin: envSiteUrl,
      lanDetected: false,
    };
  }

  if (isNonLoopbackOrigin(vercelProdOrigin)) {
    return {
      browserOrigin: isNonLoopbackOrigin(browserOrigin) ? browserOrigin : vercelProdOrigin,
      qrOrigin: vercelProdOrigin,
      lanDetected: false,
    };
  }

  if (isNonLoopbackOrigin(vercelDeployOrigin)) {
    return {
      browserOrigin: isNonLoopbackOrigin(browserOrigin) ? browserOrigin : vercelDeployOrigin,
      qrOrigin: vercelDeployOrigin,
      lanDetected: false,
    };
  }

  if (isVercelRuntime) {
    throw new Error(
      "Unable to resolve a non-localhost public HTTPS domain for Demo QR generation on Vercel."
    );
  }

  // Local development only: upgrade localhost to LAN IPv4 so phones on the same Wi-Fi can scan the QR
  const fallbackLocal = browserOrigin || "http://localhost:3000";
  try {
    const parsed = new URL(fallbackLocal);
    if (isLoopbackHostname(parsed.hostname)) {
      const lanIp = resolveLanIpv4Host();
      if (lanIp) {
        const portPart = parsed.port ? `:${parsed.port}` : "";
        return {
          browserOrigin: fallbackLocal,
          qrOrigin: `${parsed.protocol}//${lanIp}${portPart}`,
          lanDetected: true,
        };
      }
    }
  } catch {
    // Fallback cleanly in local development
  }

  return { browserOrigin: fallbackLocal, qrOrigin: fallbackLocal, lanDetected: false };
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
      {
        status: 201,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("POST /api/payments/demo/create-session error:", error);
    return NextResponse.json(
      { error: "Unable to create Tripora Demo Payment Gateway session." },
      { status: 500 }
    );
  }
}
