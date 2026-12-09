import crypto from "node:crypto";

export const CASHFREE_SANDBOX_BASE_URL = "https://sandbox.cashfree.com/pg";
export const CASHFREE_DEFAULT_API_VERSION = "2025-01-01";

export interface CashfreeCredentialsResult {
  ok: true;
  appId: string;
  secretKey: string;
  apiBaseUrl: string;
  apiVersion: string;
}

export interface CashfreeCredentialsError {
  ok: false;
  status: number;
  code: "CASHFREE_NOT_CONFIGURED" | "LIVE_MODE_DISABLED";
  error: string;
}

export function getCashfreeSandboxCredentials():
  | CashfreeCredentialsResult
  | CashfreeCredentialsError {
  const appId = (process.env.CASHFREE_APP_ID || "").trim();
  const secretKey = (process.env.CASHFREE_SECRET_KEY || "").trim();

  if (!appId || !secretKey) {
    return {
      ok: false,
      status: 503,
      code: "CASHFREE_NOT_CONFIGURED",
      error:
        "Cashfree Sandbox credentials (CASHFREE_APP_ID and CASHFREE_SECRET_KEY) are not configured on the server.",
    };
  }

  const rawBase = (
    process.env.CASHFREE_API_BASE_URL || CASHFREE_SANDBOX_BASE_URL
  )
    .trim()
    .replace(/\/+$/, "");

  let parsedHost = "";
  try {
    parsedHost = new URL(rawBase).hostname.toLowerCase();
  } catch {
    return {
      ok: false,
      status: 503,
      code: "CASHFREE_NOT_CONFIGURED",
      error: "Configured Cashfree API base URL is invalid.",
    };
  }

  // Strictly enforce SANDBOX ONLY — block live Cashfree API host
  if (parsedHost !== "sandbox.cashfree.com") {
    return {
      ok: false,
      status: 403,
      code: "LIVE_MODE_DISABLED",
      error:
        "Only Cashfree Sandbox (sandbox.cashfree.com) is permitted in Tripora. Live endpoints are disabled.",
    };
  }

  const apiVersion =
    (process.env.CASHFREE_API_VERSION || CASHFREE_DEFAULT_API_VERSION).trim() ||
    CASHFREE_DEFAULT_API_VERSION;

  return {
    ok: true,
    appId,
    secretKey,
    apiBaseUrl: rawBase,
    apiVersion,
  };
}

export function generateCashfreeOrderId(): string {
  // Unique 24-char order ID accepted by Cashfree (3-45 chars: [A-Za-z0-9_-])
  return `CF_${crypto.randomBytes(9).toString("hex").toUpperCase()}`;
}

export function sanitizeCashfreeCustomerId(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 48);
  return cleaned || `cust_${crypto.randomBytes(6).toString("hex")}`;
}

export function sanitizeCashfreePhone(raw: string | null | undefined): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return "9999999999";
}

export interface CashfreeOrderApiResponse {
  cf_order_id?: string | number;
  order_id: string;
  entity?: string;
  order_currency: string;
  order_amount: number;
  order_status: string;
  payment_session_id?: string;
  order_expiry_time?: string;
  created_at?: string;
}

export interface CashfreePaymentAttemptApiResponse {
  cf_payment_id?: string | number;
  order_id?: string;
  entity?: string;
  payment_currency?: string;
  order_amount?: number;
  payment_amount?: number;
  payment_status?: string;
  payment_group?: string;
  payment_time?: string;
  payment_completion_time?: string;
  bank_reference?: string;
  payment_message?: string;
  error_details?: {
    error_code?: string;
    error_description?: string;
    error_reason?: string;
  } | null;
}

export async function createCashfreeSandboxOrder(input: {
  orderId: string;
  amountInr: number;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  returnUrl: string;
  notifyUrl: string;
  orderNote: string;
  paymentMethods?: string;
}): Promise<
  | { ok: true; order: CashfreeOrderApiResponse; paymentSessionId: string }
  | { ok: false; status: number; code?: string; error: string }
> {
  const creds = getCashfreeSandboxCredentials();
  if (!creds.ok) {
    return creds;
  }

  if (!Number.isFinite(input.amountInr) || input.amountInr <= 0) {
    return {
      ok: false,
      status: 400,
      error: "Order amount in INR must be positive.",
    };
  }

  const orderMeta: Record<string, string> = {
    return_url: input.returnUrl,
    notify_url: input.notifyUrl,
  };
  if (input.paymentMethods) {
    orderMeta.payment_methods = input.paymentMethods;
  }

  try {
    const res = await fetch(`${creds.apiBaseUrl}/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-version": creds.apiVersion,
        "x-client-id": creds.appId,
        "x-client-secret": creds.secretKey,
      },
      body: JSON.stringify({
        order_id: input.orderId,
        order_amount: Number(input.amountInr.toFixed(2)),
        order_currency: "INR",
        customer_details: {
          customer_id: sanitizeCashfreeCustomerId(input.customerId),
          customer_name: String(input.customerName || "Tripora Guest").slice(0, 90),
          customer_email: String(input.customerEmail || "guest@tripora.travel").slice(0, 90),
          customer_phone: sanitizeCashfreePhone(input.customerPhone),
        },
        order_meta: orderMeta,
        order_note: String(input.orderNote || "Tripora Travel Booking").slice(0, 180),
      }),
      cache: "no-store",
    });

    const json = (await res.json().catch(() => null)) as
      | (CashfreeOrderApiResponse & { message?: string; code?: string })
      | null;

    if (!res.ok || !json || !json.payment_session_id || !json.order_id) {
      return {
        ok: false,
        status: res.status >= 400 && res.status < 500 ? 400 : 502,
        error:
          json?.message ||
          `Cashfree Sandbox order creation failed (HTTP ${res.status}).`,
      };
    }

    return {
      ok: true,
      order: json,
      paymentSessionId: json.payment_session_id,
    };
  } catch (err) {
    console.error("Cashfree Sandbox order creation network error:", err);
    return {
      ok: false,
      status: 502,
      error: "Unable to reach Cashfree Sandbox Orders API.",
    };
  }
}

export async function fetchCashfreeSandboxOrder(orderId: string): Promise<
  | { ok: true; order: CashfreeOrderApiResponse }
  | { ok: false; status: number; code?: string; error: string }
> {
  const creds = getCashfreeSandboxCredentials();
  if (!creds.ok) {
    return creds;
  }

  try {
    const res = await fetch(
      `${creds.apiBaseUrl}/orders/${encodeURIComponent(orderId)}`,
      {
        method: "GET",
        headers: {
          "x-api-version": creds.apiVersion,
          "x-client-id": creds.appId,
          "x-client-secret": creds.secretKey,
        },
        cache: "no-store",
      }
    );
    const json = (await res.json().catch(() => null)) as
      | (CashfreeOrderApiResponse & { message?: string })
      | null;
    if (!res.ok || !json || typeof json.order_id !== "string") {
      return {
        ok: false,
        status: res.status === 404 ? 404 : 502,
        error:
          json?.message ||
          `Unable to verify Cashfree Sandbox order ${orderId} (HTTP ${res.status}).`,
      };
    }
    return { ok: true, order: json };
  } catch (err) {
    console.error("Cashfree Sandbox order fetch error:", err);
    return {
      ok: false,
      status: 502,
      error: "Unable to query Cashfree Sandbox Orders API.",
    };
  }
}

export async function fetchCashfreeSandboxOrderPayments(orderId: string): Promise<
  | { ok: true; payments: CashfreePaymentAttemptApiResponse[] }
  | { ok: false; status: number; code?: string; error: string }
> {
  const creds = getCashfreeSandboxCredentials();
  if (!creds.ok) {
    return creds;
  }

  try {
    const res = await fetch(
      `${creds.apiBaseUrl}/orders/${encodeURIComponent(orderId)}/payments`,
      {
        method: "GET",
        headers: {
          "x-api-version": creds.apiVersion,
          "x-client-id": creds.appId,
          "x-client-secret": creds.secretKey,
        },
        cache: "no-store",
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(json)) {
      const errMsg =
        (json && typeof json === "object" && "message" in json
          ? String((json as { message?: unknown }).message)
          : "") ||
        `Unable to fetch Cashfree payments for order ${orderId} (HTTP ${res.status}).`;
      return {
        ok: false,
        status: res.status === 404 ? 404 : 502,
        error: errMsg,
      };
    }
    return {
      ok: true,
      payments: json as CashfreePaymentAttemptApiResponse[],
    };
  } catch (err) {
    console.error("Cashfree Sandbox payments fetch error:", err);
    return {
      ok: false,
      status: 502,
      error: "Unable to query Cashfree Sandbox Payments API.",
    };
  }
}

/**
 * Verifies Cashfree Webhook HMAC-SHA256 signature using constant-time comparison:
 *   signature = base64(hmac_sha256(secretKey, timestamp + rawBody))
 */
export function verifyCashfreeWebhookSignature(input: {
  rawBody: string;
  signature: string;
  timestamp: string;
  secretKey: string;
}): boolean {
  if (
    !input.rawBody ||
    !input.signature ||
    !input.timestamp ||
    !input.secretKey
  ) {
    return false;
  }

  const signedPayload = `${input.timestamp}${input.rawBody}`;
  const expectedBase64 = crypto
    .createHmac("sha256", input.secretKey)
    .update(signedPayload, "utf8")
    .digest("base64");

  const expectedBuf = Buffer.from(expectedBase64, "utf8");
  const receivedBuf = Buffer.from(input.signature.trim(), "utf8");
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}
