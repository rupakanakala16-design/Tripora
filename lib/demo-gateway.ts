import crypto from "node:crypto";
import os from "node:os";

export const DEMO_GATEWAY_OTP = "666999";
export const DEMO_SESSION_TTL_MS = 10 * 60 * 1000; // 10 minutes

function getDemoSigningSecret(): string {
  const configured =
    process.env.BOOKING_ACCESS_SECRET ||
    process.env.AUTH_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (configured && configured.trim().length >= 16) {
    return configured.trim();
  }
  return crypto.createHash("sha256").update(process.cwd()).digest("hex");
}

export function generateDemoTransactionRef(): string {
  return `TRP_DEMO_${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
}

export function generateDemoPaymentReceiptRef(): string {
  return `DEMO_PAY_${crypto.randomBytes(7).toString("hex").toUpperCase()}`;
}

export function signDemoSimulatorToken(txnid: string, expMs: number): string {
  return crypto
    .createHmac("sha256", getDemoSigningSecret())
    .update(`tripora_demo_sim:${txnid}:${expMs}`, "utf8")
    .digest("hex");
}

export function verifyDemoSimulatorToken(input: {
  txnid: string;
  expMs: number;
  signature: string;
}): { ok: true } | { ok: false; code: "INVALID_TOKEN" | "SESSION_EXPIRED"; error: string } {
  const cleanTxn = (input.txnid || "").trim();
  const cleanSig = (input.signature || "").trim().toLowerCase();

  if (!cleanTxn || !Number.isFinite(input.expMs) || !/^[a-f0-9]{64}$/.test(cleanSig)) {
    return {
      ok: false,
      code: "INVALID_TOKEN",
      error: "Invalid demo simulator session signature or transaction reference.",
    };
  }

  const expected = signDemoSimulatorToken(cleanTxn, input.expMs);
  const expectedBuf = Buffer.from(expected, "utf8");
  const receivedBuf = Buffer.from(cleanSig, "utf8");
  if (expectedBuf.length !== receivedBuf.length || !crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
    return {
      ok: false,
      code: "INVALID_TOKEN",
      error: "Invalid demo simulator security token.",
    };
  }

  if (Date.now() > input.expMs) {
    return {
      ok: false,
      code: "SESSION_EXPIRED",
      error: "This demo payment session has expired. Please start a new session from Tripora Checkout.",
    };
  }

  return { ok: true };
}

export function resolveLanIpv4Host(): string | null {
  try {
    const nets = os.networkInterfaces();
    for (const entries of Object.values(nets)) {
      if (!entries) continue;
      for (const info of entries) {
        if (
          info.family === "IPv4" &&
          !info.internal &&
          (info.address.startsWith("192.168.") ||
            info.address.startsWith("10.") ||
            /^172\.(1[6-9]|2\d|3[0-1])\./.test(info.address))
        ) {
          return info.address;
        }
      }
    }
  } catch {
    // Ignore interface lookup restrictions
  }
  return null;
}
