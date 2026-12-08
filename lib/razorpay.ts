import crypto from "node:crypto";

export interface RazorpayCredentialsResult {
  ok: true;
  keyId: string;
  keySecret: string;
  apiBaseUrl: string;
}

export interface RazorpayCredentialsError {
  ok: false;
  status: number;
  code: "RAZORPAY_NOT_CONFIGURED" | "LIVE_MODE_DISABLED";
  error: string;
}

export function getRazorpayTestCredentials():
  | RazorpayCredentialsResult
  | RazorpayCredentialsError {
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();

  if (!keyId || !keySecret) {
    return {
      ok: false,
      status: 503,
      code: "RAZORPAY_NOT_CONFIGURED",
      error:
        "Razorpay test credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured on the server.",
    };
  }

  // Strictly enforce TEST MODE ONLY
  if (!keyId.startsWith("rzp_test_")) {
    return {
      ok: false,
      status: 403,
      code: "LIVE_MODE_DISABLED",
      error:
        "Only Razorpay Test Mode keys (rzp_test_*) are permitted. Live keys are disabled.",
    };
  }

  const rawBase = (process.env.RAZORPAY_API_BASE_URL || "https://api.razorpay.com").trim();
  const apiBaseUrl = rawBase.replace(/\/+$/, "");

  return {
    ok: true,
    keyId,
    keySecret,
    apiBaseUrl,
  };
}

export interface RazorpayOrderApiResponse {
  id: string;
  entity: "order";
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string;
  status: string;
  created_at: number;
}

export async function createRazorpayTestOrder(input: {
  amountPaise: number;
  receipt: string;
  notes: Record<string, string>;
}): Promise<
  | { ok: true; keyId: string; order: RazorpayOrderApiResponse }
  | { ok: false; status: number; code?: string; error: string }
> {
  const creds = getRazorpayTestCredentials();
  if (!creds.ok) {
    return creds;
  }

  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    return { ok: false, status: 400, error: "Order amount in paise must be a positive integer." };
  }

  const authHeader = `Basic ${Buffer.from(`${creds.keyId}:${creds.keySecret}`, "utf8").toString("base64")}`;

  try {
    const res = await fetch(`${creds.apiBaseUrl}/v1/orders`, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: "INR",
        receipt: input.receipt.slice(0, 40),
        notes: input.notes,
      }),
      cache: "no-store",
    });

    const json = await res.json().catch(() => null);
    if (!res.ok || !json || typeof json.id !== "string") {
      const rpError =
        json?.error?.description ||
        json?.error?.reason ||
        `Razorpay order creation failed (HTTP ${res.status}).`;
      return {
        ok: false,
        status: res.status >= 400 && res.status < 500 ? 400 : 502,
        error: rpError,
      };
    }

    return {
      ok: true,
      keyId: creds.keyId,
      order: json as RazorpayOrderApiResponse,
    };
  } catch (err) {
    console.error("Razorpay order creation network error:", err);
    return {
      ok: false,
      status: 502,
      error: "Unable to reach Razorpay Test Orders API.",
    };
  }
}

export function verifyRazorpayPaymentSignature(input: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  if (!input.orderId || !input.paymentId || !input.signature || !input.keySecret) {
    return false;
  }

  const payload = `${input.orderId}|${input.paymentId}`;
  const expectedHex = crypto
    .createHmac("sha256", input.keySecret)
    .update(payload)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const receivedBuf = Buffer.from(input.signature.trim(), "utf8");
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export function getRazorpayWebhookSecret():
  | { ok: true; secret: string }
  | { ok: false; status: number; code: string; error: string } {
  const secret = (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      code: "WEBHOOK_SECRET_NOT_CONFIGURED",
      error: "RAZORPAY_WEBHOOK_SECRET is not configured on the server.",
    };
  }
  return { ok: true, secret };
}

export function verifyRazorpayWebhookSignature(input: {
  rawBody: string;
  signature: string;
  webhookSecret: string;
}): boolean {
  if (!input.rawBody || !input.signature || !input.webhookSecret) {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha256", input.webhookSecret)
    .update(input.rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const receivedBuf = Buffer.from(input.signature.trim(), "utf8");
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export async function fetchRazorpayTestOrderStatus(orderId: string): Promise<
  | { ok: true; order: RazorpayOrderApiResponse }
  | { ok: false; status: number; error: string }
> {
  const creds = getRazorpayTestCredentials();
  if (!creds.ok) {
    return creds;
  }

  const authHeader = `Basic ${Buffer.from(`${creds.keyId}:${creds.keySecret}`, "utf8").toString("base64")}`;
  try {
    const res = await fetch(`${creds.apiBaseUrl}/v1/orders/${encodeURIComponent(orderId)}`, {
      method: "GET",
      headers: {
        Authorization: authHeader,
      },
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || typeof json.id !== "string") {
      return {
        ok: false,
        status: res.status === 404 ? 404 : 502,
        error:
          json?.error?.description ||
          `Unable to verify Razorpay order ${orderId} status (HTTP ${res.status}).`,
      };
    }
    return { ok: true, order: json as RazorpayOrderApiResponse };
  } catch (err) {
    console.error("Razorpay order fetch error:", err);
    return {
      ok: false,
      status: 502,
      error: "Unable to query Razorpay Test Orders API for order status.",
    };
  }
}
