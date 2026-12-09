"use client";

import React, { Suspense, use, useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { fetchAuthorizedBookingClient } from "@/lib/booking-checkout-client";
import {
  calculatePaymentAmounts,
  getAdvancePaymentPercent,
} from "@/lib/booking-pricing";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentMethodLabel,
  formatPaymentPlanLabel,
  formatPaymentStatusLabel,
  isBookingFullyPaid,
  isBookingPartiallyPaid,
  type BookingRecord,
  type DemoPaymentMethodId,
  type DemoPaymentOutcome,
  type PaymentPlan,
} from "@/lib/booking-types";
import BookingHeader from "../../../components/BookingHeader";

interface UpiOption {
  id: DemoPaymentMethodId;
  label: string;
  badge: string;
  description: string;
  accent: string;
}

const UPI_OPTIONS: UpiOption[] = [
  {
    id: "upi_gpay",
    label: "Google Pay",
    badge: "GPay",
    description: "Simulated instant UPI approval via Google Pay",
    accent: "from-[#4285F4]/25 to-[#34A853]/20 border-[#4285F4]/45",
  },
  {
    id: "upi_phonepe",
    label: "PhonePe",
    badge: "Pe",
    description: "Simulated instant UPI approval via PhonePe",
    accent: "from-[#5F259F]/30 to-[#A855F7]/20 border-[#A855F7]/45",
  },
  {
    id: "upi_paytm",
    label: "Paytm",
    badge: "Paytm",
    description: "Simulated UPI & wallet flow via Paytm",
    accent: "from-[#00BAF2]/25 to-[#002970]/25 border-[#00BAF2]/45",
  },
  {
    id: "upi_other",
    label: "Other UPI Apps",
    badge: "UPI+",
    description: "BHIM, Amazon Pay, CRED or WhatsApp Pay UPI",
    accent: "from-[#A855F7]/25 to-[#FF9FC7]/20 border-[#A855F7]/45",
  },
  {
    id: "upi_id",
    label: "UPI ID",
    badge: "@upi",
    description: "Enter an illustrative demo UPI handle (no PIN needed)",
    accent: "from-[#FF9FC7]/20 to-[#16B8B0]/20 border-[#FF9FC7]/45",
  },
  {
    id: "upi_qr",
    label: "QR Payment",
    badge: "QR",
    description: "Scan on a second mobile phone to open Tripora Payment Simulator",
    accent: "from-[#16B8B0]/25 to-[#59416F]/25 border-[#16B8B0]/45",
  },
];

const DEMO_WALLETS = [
  "Amazon Pay Wallet (Demo)",
  "PhonePe Wallet (Demo)",
  "Paytm Wallet (Demo)",
  "Mobikwik Wallet (Demo)",
] as const;

const OTHER_UPI_APPS = [
  "BHIM UPI",
  "Amazon Pay UPI",
  "CRED UPI",
  "WhatsApp Pay UPI",
] as const;

const DEMO_CARDS = {
  card_credit: [
    { id: "Visa Demo •••• 4242", label: "Visa Platinum (Demo)", mask: "•••• •••• •••• 4242", exp: "12/29" },
    { id: "Mastercard Demo •••• 5555", label: "Mastercard World (Demo)", mask: "•••• •••• •••• 5555", exp: "08/30" },
  ],
  card_debit: [
    { id: "RuPay Demo •••• 9912", label: "RuPay Select Debit (Demo)", mask: "•••• •••• •••• 9912", exp: "05/29" },
    { id: "Visa Debit Demo •••• 1111", label: "Visa Classic Debit (Demo)", mask: "•••• •••• •••• 1111", exp: "11/28" },
  ],
} as const;

const DEMO_BANKS = [
  { id: "HDFC Bank", short: "HDFC", tag: "Popular Bank" },
  { id: "ICICI Bank", short: "ICICI", tag: "Popular Bank" },
  { id: "State Bank of India", short: "SBI", tag: "Popular Bank" },
  { id: "Axis Bank", short: "AXIS", tag: "Popular Bank" },
  { id: "Kotak Mahindra Bank", short: "KOTAK", tag: "Popular Bank" },
] as const;

const ALL_NET_BANKS = [
  "HDFC Bank",
  "ICICI Bank",
  "State Bank of India",
  "Axis Bank",
  "Kotak Mahindra Bank",
  "Punjab National Bank",
  "Bank of Baroda",
  "Canara Bank",
  "IndusInd Bank",
  "IDFC FIRST Bank",
  "Yes Bank",
] as const;

type GatewayMode = "checking" | "cashfree_sandbox" | "demo_mode" | "unavailable";

interface CashfreeCheckoutResult {
  error?: { message?: string };
  redirect?: boolean;
  paymentDetails?: unknown;
}

interface CashfreeSdkInstance {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: "_self" | "_blank" | "_top" | "_modal";
  }) => Promise<CashfreeCheckoutResult>;
}

type CashfreeSdkFactory = (config: {
  mode: "sandbox" | "production";
}) => CashfreeSdkInstance;

function loadCashfreeSdk(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  const w = window as unknown as { Cashfree?: CashfreeSdkFactory };
  if (w.Cashfree) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://sdk.cashfree.com/js/v3/cashfree.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function CheckoutContent({ bookingId }: { bookingId: string }) {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);

  const [gatewayMode, setGatewayMode] = useState<GatewayMode>("checking");
  const [selectedPlan, setSelectedPlan] = useState<PaymentPlan>("full");
  const [selectedMethod, setSelectedMethod] = useState<DemoPaymentMethodId>("upi_gpay");
  const [selectedOtherUpiApp, setSelectedOtherUpiApp] = useState<string>(OTHER_UPI_APPS[0]);
  const [demoUpiId, setDemoUpiId] = useState("traveller.demo@upi");
  const [selectedCreditPreset, setSelectedCreditPreset] = useState<string>(
    DEMO_CARDS.card_credit[0].id
  );
  const [selectedDebitPreset, setSelectedDebitPreset] = useState<string>(
    DEMO_CARDS.card_debit[0].id
  );
  const [selectedBank, setSelectedBank] = useState<string>(DEMO_BANKS[0].id);
  const [selectedWallet, setSelectedWallet] = useState<string>(DEMO_WALLETS[0]);

  const [step, setStep] = useState<"select" | "processing" | "confirm_demo">("select");
  const [processingLabel, setProcessingLabel] = useState<string>(
    "Preparing secure payment checkout..."
  );
  const [processingOutcome, setProcessingOutcome] = useState<DemoPaymentOutcome | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<{
    type: "error" | "pending" | "info";
    text: string;
  } | null>(null);

  // Live Scannable QR & Simulator session state
  const [demoQrSession, setDemoQrSession] = useState<{
    txnid: string;
    expMs: number;
    sig: string;
    simulatorPath: string;
    mobileQrUrl: string;
    lanDetected: boolean;
    qrDataUrl: string;
    amountInr: number;
    paymentPlan: string;
    methodId: DemoPaymentMethodId;
  } | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrRemainingSec, setQrRemainingSec] = useState(0);
  const [checkingQrStatus, setCheckingQrStatus] = useState(false);

  // Guest recovery state if cookie isn't matched
  const [lookupRef, setLookupRef] = useState("");
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [verifyingLookup, setVerifyingLookup] = useState(false);

  const resolveToken = useCallback(() => {
    const paramToken = searchParams.get("token");
    if (paramToken) return paramToken;
    try {
      return sessionStorage.getItem(`tripora_booking_token_${bookingId}`) || "";
    } catch {
      return "";
    }
  }, [bookingId, searchParams]);

  const token = resolveToken();
  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";
  const tokenAmp = token ? `&token=${encodeURIComponent(token)}` : "";

  const loadBooking = useCallback(
    async (explicitToken?: string) => {
      const tk = explicitToken ?? resolveToken();
      try {
        const result = await fetchAuthorizedBookingClient(bookingId, tk);
        if (result.status === 401 || result.status === 403) {
          setAccessDenied(true);
          setErrorMsg(null);
          return;
        }
        if (!result.ok || !result.booking) {
          setErrorMsg(result.error || "Booking not found.");
          return;
        }
        const b = result.booking;
        setBooking(b);
        const queryPlan = searchParams.get("plan");
        if (queryPlan === "advance" || queryPlan === "full") {
          setSelectedPlan(queryPlan);
        } else {
          setSelectedPlan(b.payment_plan === "advance" ? "advance" : "full");
        }
        setAccessDenied(false);
        setErrorMsg(null);
      } catch {
        setErrorMsg("Network error loading booking checkout details.");
      } finally {
        setLoading(false);
      }
    },
    [bookingId, resolveToken, searchParams]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      const [, statusRes] = await Promise.all([
        loadBooking(),
        fetch("/api/payments/status", { cache: "no-store" }).catch(() => null),
      ]);
      if (!active) return;
      if (statusRes && statusRes.ok) {
        const statusJson = await statusRes.json().catch(() => null);
        if (statusJson?.provider === "cashfree_sandbox") {
          setGatewayMode("cashfree_sandbox");
        } else if (statusJson?.demoModeAllowed) {
          setGatewayMode("demo_mode");
        } else {
          setGatewayMode("unavailable");
        }
      } else {
        setGatewayMode("demo_mode");
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadBooking]);

  const handleLookupUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyingLookup(true);
    setLookupError(null);
    try {
      const res = await fetch("/api/bookings/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingReference: lookupRef, email: lookupEmail }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLookupError(json.error || "Verification failed.");
        return;
      }
      const nextToken = json.accessToken as string;
      try {
        sessionStorage.setItem(`tripora_booking_token_${bookingId}`, nextToken);
      } catch {
        // Ignore storage error
      }
      setLoading(true);
      await loadBooking(nextToken);
    } catch {
      setLookupError("Network error verifying booking reference.");
    } finally {
      setVerifyingLookup(false);
    }
  };

  const getMethodDetail = (): string => {
    switch (selectedMethod) {
      case "upi_other":
        return selectedOtherUpiApp;
      case "upi_id":
        return demoUpiId.trim() || "traveller.demo@upi";
      case "card_credit":
        return selectedCreditPreset;
      case "card_debit":
        return selectedDebitPreset;
      case "net_banking":
        return selectedBank;
      case "wallet":
        return selectedWallet;
      case "upi_qr":
        return "Tripora Simulator QR";
      default:
        return "Demo Flow";
    }
  };

  const getAttemptPlan = useCallback(() => {
    if (!booking) return selectedPlan;
    const amountPaidNow = Math.max(0, Math.round(Number(booking.amount_paid) || 0));
    const isPartially =
      isBookingPartiallyPaid(booking.payment_status) ||
      (amountPaidNow > 0 && amountPaidNow < booking.total_amount);
    return isPartially ? "remaining_balance" : selectedPlan;
  }, [booking, selectedPlan]);

  const createDemoSession = useCallback(
    async (methodOverride?: DemoPaymentMethodId, planOverride?: PaymentPlan) => {
      if (!booking) return null;
      const targetMethod = methodOverride || selectedMethod;
      const amountPaidNow = Math.max(0, Math.round(Number(booking.amount_paid) || 0));
      const isPartially =
        isBookingPartiallyPaid(booking.payment_status) ||
        (amountPaidNow > 0 && amountPaidNow < booking.total_amount);
      const requestPlan = isPartially
        ? "remaining_balance"
        : planOverride || getAttemptPlan();
      setQrLoading(true);
      setCheckoutNotice(null);
      try {
        const res = await fetch("/api/payments/demo/create-session", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { "x-booking-token": token } : {}),
          },
          body: JSON.stringify({
            bookingId: booking.id,
            paymentPlan: requestPlan,
            methodId: targetMethod,
            methodDetail:
              targetMethod === "upi_other"
                ? selectedOtherUpiApp
                : targetMethod === "upi_id"
                  ? demoUpiId.trim() || "traveller.demo@upi"
                  : targetMethod === "card_credit"
                    ? selectedCreditPreset
                    : targetMethod === "card_debit"
                      ? selectedDebitPreset
                      : targetMethod === "net_banking"
                        ? selectedBank
                        : targetMethod === "wallet"
                          ? selectedWallet
                          : "Tripora QR Simulator",
            accessToken: token || undefined,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.txnid) {
          setCheckoutNotice({
            type: "error",
            text: json?.error || "Could not start demo simulator session.",
          });
          return null;
        }

        const nextSession = {
          txnid: json.txnid as string,
          expMs: Number(json.expMs),
          sig: json.sig as string,
          simulatorPath: json.simulatorPath as string,
          mobileQrUrl: json.mobileQrUrl as string,
          lanDetected: Boolean(json.lanDetected),
          qrDataUrl: json.qrDataUrl as string,
          amountInr: Number(json.amountInr),
          paymentPlan: String(json.paymentPlan),
          methodId: targetMethod,
        };
        setDemoQrSession(nextSession);
        setQrRemainingSec(Math.max(0, Math.floor((nextSession.expMs - Date.now()) / 1000)));
        return nextSession;
      } catch {
        setCheckoutNotice({
          type: "error",
          text: "Network error starting Tripora Demo Gateway session.",
        });
        return null;
      } finally {
        setQrLoading(false);
      }
    },
    [
      booking,
      demoUpiId,
      getAttemptPlan,
      selectedBank,
      selectedCreditPreset,
      selectedDebitPreset,
      selectedMethod,
      selectedOtherUpiApp,
      selectedWallet,
      token,
    ]
  );

  const pollDemoSessionStatus = useCallback(
    async (txnidToCheck: string, manualCheck = false) => {
      if (!booking || !txnidToCheck) return;
      if (manualCheck) setCheckingQrStatus(true);
      try {
        const res = await fetch(
          `/api/payments/demo/session?bookingId=${encodeURIComponent(
            booking.id
          )}&txnid=${encodeURIComponent(txnidToCheck)}${tokenAmp}`,
          { cache: "no-store" }
        );
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) return;

        const simState = json.simulatorState as string;
        if (json.booking) {
          setBooking(json.booking as BookingRecord);
        }

        if (simState === "SUCCESS") {
          router.push(
            `/bookings/${encodeURIComponent(booking.id)}/payment-success?mode=demo&orderId=${encodeURIComponent(
              txnidToCheck
            )}&paymentId=${encodeURIComponent(
              json.paymentId || ""
            )}&method=${encodeURIComponent(demoQrSession?.methodId || selectedMethod)}${tokenAmp}`
          );
          return;
        }

        if (simState === "USER_DROPPED" || simState === "FAILED") {
          const outcomeSlug = simState === "USER_DROPPED" ? "user_dropped" : "failed";
          router.push(
            `/bookings/${encodeURIComponent(booking.id)}/payment-failed?mode=demo&outcome=${outcomeSlug}&orderId=${encodeURIComponent(
              txnidToCheck
            )}&reason=${encodeURIComponent(json.failureReason || "")}${tokenAmp}`
          );
          return;
        }

        if (simState === "PENDING" && manualCheck) {
          setCheckoutNotice({
            type: "pending",
            text: `Transaction ${txnidToCheck} is currently PENDING confirmation in Tripora Payment Simulator. You can complete it in the simulator or check status again.`,
          });
        } else if (simState === "EXPIRED") {
          setQrRemainingSec(0);
          setCheckoutNotice({
            type: "info",
            text: "Demo QR session expired. Generate a fresh QR code to continue.",
          });
        }
      } catch {
        // Ignore transient poll failure
      } finally {
        if (manualCheck) setCheckingQrStatus(false);
      }
    },
    [booking, demoQrSession, router, selectedMethod, tokenAmp]
  );

  // Countdown + polling loop while QR / Simulator session is active
  useEffect(() => {
    if (!demoQrSession || !booking) return;

    const tick = window.setInterval(() => {
      const secs = Math.max(0, Math.floor((demoQrSession.expMs - Date.now()) / 1000));
      setQrRemainingSec(secs);
    }, 1000);

    const poll = window.setInterval(() => {
      void pollDemoSessionStatus(demoQrSession.txnid, false);
    }, 2500);

    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [booking, demoQrSession, pollDemoSessionStatus]);

  const pendingTxnParam = searchParams.get("pendingTxnid") || "";

  const launchCashfreeSandboxCheckout = async () => {
    if (!booking) return;
    setProcessingLabel("Creating Cashfree Sandbox order & payment session on server...");
    setStep("processing");

    try {
      const requestPlan = getAttemptPlan();
      const orderRes = await fetch("/api/payments/cashfree/create-order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "x-booking-token": token } : {}),
        },
        body: JSON.stringify({
          bookingId: booking.id,
          paymentPlan: requestPlan,
          paymentMethod: selectedMethod,
          accessToken: token || undefined,
        }),
      });
      const orderJson = await orderRes.json().catch(() => null);

      if (!orderRes.ok) {
        if (orderJson?.code === "CASHFREE_NOT_CONFIGURED") {
          setGatewayMode("demo_mode");
          setStep("confirm_demo");
          setCheckoutNotice({
            type: "info",
            text: "Cashfree Sandbox credentials are not configured on this server yet. Switched safely to Demo Checkout mode.",
          });
          return;
        }
        setStep("select");
        setCheckoutNotice({
          type: "error",
          text: orderJson?.error || "Could not create Cashfree Sandbox payment order.",
        });
        return;
      }

      if (!orderJson?.paymentSessionId) {
        setStep("select");
        setCheckoutNotice({
          type: "error",
          text: "Server did not return a valid Cashfree paymentSessionId.",
        });
        return;
      }

      setProcessingLabel(
        `Loading Cashfree Sandbox Hosted Redirect Checkout (${formatPaymentMethodLabel(selectedMethod)})...`
      );
      const sdkLoaded = await loadCashfreeSdk();
      const CashfreeFactory = (
        window as unknown as { Cashfree?: CashfreeSdkFactory }
      ).Cashfree;

      if (!sdkLoaded || !CashfreeFactory) {
        setStep("select");
        setCheckoutNotice({
          type: "error",
          text: "Could not load Cashfree Web SDK (sdk.cashfree.com). Please check network access and retry.",
        });
        return;
      }

      const cashfree = CashfreeFactory({ mode: "sandbox" });
      const checkoutResult = await cashfree.checkout({
        paymentSessionId: String(orderJson.paymentSessionId),
        redirectTarget: "_self",
      });

      if (checkoutResult?.error) {
        setStep("select");
        setCheckoutNotice({
          type: "error",
          text:
            checkoutResult.error.message ||
            "Cashfree Sandbox checkout could not redirect. Please retry.",
        });
      }
    } catch {
      setStep("select");
      setCheckoutNotice({
        type: "error",
        text: "Network error initializing Cashfree Sandbox Checkout.",
      });
    }
  };

  const handleContinueToPayment = async () => {
    setCheckoutNotice(null);
    if (selectedMethod === "upi_id") {
      const clean = demoUpiId.trim();
      if (!clean || !clean.includes("@") || clean.length < 5) {
        setCheckoutNotice({
          type: "error",
          text: "Please enter a valid UPI handle (for example: traveller.demo@upi).",
        });
        return;
      }
    }

    if (gatewayMode === "cashfree_sandbox") {
      void launchCashfreeSandboxCheckout();
      return;
    }

    if (gatewayMode === "unavailable") {
      setCheckoutNotice({
        type: "error",
        text: "Payment gateway is currently unavailable under current server configuration.",
      });
      return;
    }

    setProcessingLabel(
      `Creating Tripora Demo session for ${formatPaymentMethodLabel(selectedMethod)}...`
    );
    setStep("processing");
    const created = await createDemoSession(selectedMethod);
    if (!created) {
      setStep("select");
      return;
    }
    setStep("confirm_demo");
  };

  const handleSimulateOutcome = async (outcome: DemoPaymentOutcome) => {
    if (!booking) return;
    setCheckoutNotice(null);
    setProcessingOutcome(outcome);

    const requestPlan = getAttemptPlan();

    try {
      const res = await fetch("/api/payments/demo/process", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "x-booking-token": token } : {}),
        },
        body: JSON.stringify({
          bookingId: booking.id,
          paymentPlan: requestPlan,
          methodId: selectedMethod,
          methodDetail: getMethodDetail(),
          outcome,
          accessToken: token || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCheckoutNotice({
          type: "error",
          text: json.error || "Unable to complete simulated demo payment.",
        });
        setProcessingOutcome(null);
        return;
      }

      const updatedBooking = json.booking as BookingRecord;
      setBooking(updatedBooking);
      setProcessingOutcome(null);

      if (outcome === "success") {
        router.push(
          `/bookings/${encodeURIComponent(booking.id)}/payment-success?mode=demo&orderId=${encodeURIComponent(
            json.payment?.order_id || ""
          )}&paymentId=${encodeURIComponent(
            json.payment?.payment_id || ""
          )}&method=${encodeURIComponent(selectedMethod)}${tokenAmp}`
        );
        return;
      }

      if (outcome === "pending") {
        setStep("select");
        setCheckoutNotice({
          type: "pending",
          text: `DEMO MODE: ${formatPaymentMethodLabel(selectedMethod)} attempt recorded as Pending (Ref: ${json.payment?.order_id}). No real funds were moved — you can retry or simulate completion anytime.`,
        });
        return;
      }

      router.push(
        `/bookings/${encodeURIComponent(booking.id)}/payment-failed?mode=demo&outcome=failed&orderId=${encodeURIComponent(
          json.payment?.order_id || ""
        )}&reason=${encodeURIComponent(
          `DEMO MODE: Simulated ${formatPaymentMethodLabel(selectedMethod)} payment declined for demonstration.`
        )}${tokenAmp}`
      );
    } catch {
      setCheckoutNotice({
        type: "error",
        text: "Network error during simulated checkout. Please try again.",
      });
      setProcessingOutcome(null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-16 text-center text-xs font-mono text-[#E8CBD8]">
        Loading Tripora checkout &amp; server-verified pricing...
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="max-w-xl mx-auto px-6 py-14">
        <section className="bento-card-glass p-8 space-y-5">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
              PROTECTED CHECKOUT
            </span>
            <h1 className="font-display font-bold text-2xl text-[#FFFDFE] mt-1">
              Verify Booking Reference &amp; Email
            </h1>
            <p className="text-xs text-[#E8CBD8]/80 mt-2">
              Enter your Tripora Booking Reference and primary traveller email to proceed to checkout.
            </p>
          </div>
          <form onSubmit={handleLookupUnlock} className="space-y-4">
            <input
              type="text"
              required
              value={lookupRef}
              onChange={(e) => setLookupRef(e.target.value)}
              placeholder="TRP-2026-XXXXXX"
              className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] font-mono"
            />
            <input
              type="email"
              required
              value={lookupEmail}
              onChange={(e) => setLookupEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE]"
            />
            {lookupError && <p className="text-xs font-mono text-[#FF9FC7]">{lookupError}</p>}
            <button
              type="submit"
              disabled={verifyingLookup}
              className="btn-tripora-cta w-full justify-center !py-3 !text-xs"
            >
              {verifyingLookup ? "Verifying..." : "Unlock Checkout →"}
            </button>
          </form>
        </section>
      </div>
    );
  }

  if (errorMsg || !booking) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-14">
        <div className="bento-card-glass p-10 text-center space-y-4">
          <p className="text-base text-[#FFD1E3]">{errorMsg || "Booking not found."}</p>
          <Link href="/bookings" className="btn-tripora-cta inline-flex !py-2.5 !px-6 !text-xs">
            Return to My Bookings
          </Link>
        </div>
      </div>
    );
  }

  const totalAmount = Math.round(Number(booking.total_amount) || 0);
  const amountPaid = Math.max(0, Math.round(Number(booking.amount_paid) || 0));
  const advancePercent = getAdvancePaymentPercent(booking.advance_percent);
  const fullyPaid = isBookingFullyPaid(booking.payment_status);
  const partiallyPaid =
    isBookingPartiallyPaid(booking.payment_status) ||
    (amountPaid > 0 && amountPaid < totalAmount);

  const fullBreakdown = calculatePaymentAmounts({
    totalAmount,
    amountPaid: 0,
    requestedPlan: "full",
    advancePercent,
  });
  const advanceBreakdown = calculatePaymentAmounts({
    totalAmount,
    amountPaid: 0,
    requestedPlan: "advance",
    advancePercent,
  });
  const activeBreakdown = calculatePaymentAmounts({
    totalAmount,
    amountPaid,
    requestedPlan: partiallyPaid ? "remaining_balance" : selectedPlan,
    advancePercent,
  });

  const isEligible =
    booking.booking_status !== "cancelled" &&
    booking.booking_status !== "rejected" &&
    !fullyPaid &&
    booking.payment_status !== "refunded" &&
    activeBreakdown.amountPayableNow > 0;

  return (
    <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 py-10 space-y-7">
      {/* Top Action Breadcrumb & Demo Warning Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href={`/bookings/${encodeURIComponent(booking.id)}${tokenQuery}`}
          data-testid="back-to-booking-link"
          className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#E8CBD8] hover:text-[#FFFDFE] transition-colors"
        >
          ← Back to Booking ({booking.booking_reference})
        </Link>

        <div
          data-testid="demo-mode-banner"
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[11px] font-mono ${
            gatewayMode === "cashfree_sandbox"
              ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-200"
              : "bg-[#16B8B0]/15 border-[#16B8B0]/50 text-[#7EEAE4]"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full animate-pulse ${
              gatewayMode === "cashfree_sandbox" ? "bg-emerald-400" : "bg-[#16B8B0]"
            }`}
          />
          <span>
            {gatewayMode === "cashfree_sandbox"
              ? "CASHFREE SANDBOX • TEST MODE (NO REAL MONEY CHARGED)"
              : "DEMO MODE • STUDENT PROJECT SIMULATION (NO REAL MONEY TRANSFERRED)"}
          </span>
        </div>
      </div>

      {/* Paid / Cancelled Notice if not eligible */}
      {!isEligible ? (
        <section className="bento-card-glass p-8 sm:p-10 text-center space-y-4">
          <span className="inline-flex px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] font-mono uppercase text-[#FFD1E3]">
            {fullyPaid
              ? "BOOKING ALREADY SETTLED IN FULL"
              : `BOOKING ${formatBookingStatusLabel(booking.booking_status).toUpperCase()}`}
          </span>
          <h1 className="font-display font-bold text-3xl text-[#FFFDFE]">
            {fullyPaid
              ? `Payment Complete (${formatINR(totalAmount)})`
              : "Checkout Unavailable for This Reservation"}
          </h1>
          <p className="text-xs sm:text-sm text-[#E8CBD8]/85 max-w-xl mx-auto">
            {fullyPaid
              ? "This trip reservation has already been paid in full. You can inspect your receipt or booking dossier anytime."
              : "Cancelled, rejected, or refunded bookings cannot accept new checkout payments."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {fullyPaid && (
              <Link
                href={`/bookings/${encodeURIComponent(booking.id)}/payment-success${tokenQuery}`}
                className="btn-tripora-cta !py-3 !px-6 !text-xs"
              >
                View Payment Receipt →
              </Link>
            )}
            <Link
              href={`/bookings/${encodeURIComponent(booking.id)}${tokenQuery}`}
              className="px-5 py-3 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
            >
              ← Return to Booking Details
            </Link>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT 7 COLS: Payment Amount Option + Payment Method Selection / Demo Screen */}
          <div className="lg:col-span-7 space-y-6">
            {/* Step 1: Payment Plan Selector (Full vs Advance) */}
            <section className="bento-card-glass p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                    STEP 1 • SERVER-CALCULATED AMOUNT
                  </span>
                  <h2 className="font-display font-bold text-xl text-[#FFFDFE] mt-0.5">
                    {partiallyPaid
                      ? "Settle Remaining Booking Balance"
                      : "Choose Payment Schedule"}
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-[#7EEAE4]">
                  Trusted Server Total: {formatINR(totalAmount)}
                </span>
              </div>

              {partiallyPaid ? (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-300/40 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div>
                    <span className="font-semibold text-amber-200 block">
                      Advance Already Paid: {formatINR(amountPaid)}
                    </span>
                    <span className="text-[#E8CBD8]/80 font-mono text-[11px]">
                      Remaining balance payable now to complete 100% of {formatINR(totalAmount)}
                    </span>
                  </div>
                  <span className="font-display font-extrabold text-2xl text-[#FFD1E3]">
                    {formatINR(activeBreakdown.amountPayableNow)}
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <button
                    type="button"
                    data-testid="checkout-plan-full"
                    disabled={step !== "select"}
                    onClick={() => {
                      setSelectedPlan("full");
                      if (selectedMethod === "upi_qr" && gatewayMode === "demo_mode") {
                        void createDemoSession("upi_qr", "full");
                      }
                    }}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      selectedPlan === "full"
                        ? "bg-[#FF9FC7]/18 border-[#FF9FC7] shadow-[0_0_24px_rgba(255,159,199,0.2)]"
                        : "bg-white/[0.03] border-white/15 hover:border-white/30"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#FFFDFE]">
                        Full Payment (100%)
                      </span>
                      <span className="font-mono font-bold text-sm text-[#FFD1E3]">
                        {formatINR(fullBreakdown.amountPayableNow)}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#E8CBD8]/80 mt-1.5">
                      Settle complete trip amount • Remaining balance: ₹0
                    </p>
                  </button>

                  <button
                    type="button"
                    data-testid="checkout-plan-advance"
                    disabled={step !== "select"}
                    onClick={() => {
                      setSelectedPlan("advance");
                      if (selectedMethod === "upi_qr" && gatewayMode === "demo_mode") {
                        void createDemoSession("upi_qr", "advance");
                      }
                    }}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      selectedPlan === "advance"
                        ? "bg-[#16B8B0]/18 border-[#16B8B0] shadow-[0_0_24px_rgba(22,184,176,0.2)]"
                        : "bg-white/[0.03] border-white/15 hover:border-white/30"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#FFFDFE]">
                        Advance ({advancePercent}%)
                      </span>
                      <span className="font-mono font-bold text-sm text-[#7EEAE4]">
                        {formatINR(advanceBreakdown.amountPayableNow)}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#E8CBD8]/80 mt-1.5">
                      Pay {advancePercent}% now • Remaining later:{" "}
                      {formatINR(advanceBreakdown.remainingBalanceAfterPayment)}
                    </p>
                  </button>
                </div>
              )}
            </section>

            {/* Feedback Banner */}
            {(checkoutNotice || pendingTxnParam) && (
              <div
                role="alert"
                data-testid="checkout-notice-banner"
                className={`p-4 rounded-2xl border text-xs font-mono leading-relaxed flex flex-wrap items-center justify-between gap-3 ${
                  checkoutNotice?.type === "error"
                    ? "bg-rose-500/20 border-rose-400/50 text-rose-100"
                    : checkoutNotice?.type === "pending" || pendingTxnParam
                      ? "bg-amber-500/20 border-amber-300/50 text-amber-100"
                      : "bg-[#16B8B0]/15 border-[#16B8B0]/45 text-[#7EEAE4]"
                }`}
              >
                <span>
                  {checkoutNotice?.text ||
                    `DEMO MODE: Transaction ${pendingTxnParam} is currently PENDING confirmation. Check status again or retry another payment method anytime.`}
                </span>
                {pendingTxnParam && (
                  <button
                    type="button"
                    onClick={() => void pollDemoSessionStatus(pendingTxnParam, true)}
                    disabled={checkingQrStatus}
                    className="px-3 py-1.5 rounded-full bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/50 text-[11px] font-mono uppercase text-amber-100 cursor-pointer flex-shrink-0"
                  >
                    {checkingQrStatus ? "Checking..." : "Check Status Again"}
                  </button>
                )}
              </div>
            )}

            {/* Step 2: Select Payment Method OR Confirm Demo Checkout */}
            {step === "select" ? (
              <section
                data-testid="payment-method-selector"
                className="bento-card-glass p-6 sm:p-7 space-y-6"
              >
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                    {gatewayMode === "cashfree_sandbox"
                      ? "STEP 2 • SELECT PAYMENT METHOD (CASHFREE SANDBOX TEST MODE)"
                      : "STEP 2 • SELECT PAYMENT METHOD (DEMO CHECKOUT)"}
                  </span>
                  <h2 className="font-display font-bold text-2xl text-[#FFFDFE] mt-0.5">
                    Choose How You Would Like to Pay
                  </h2>
                  <p className="text-xs text-[#E8CBD8]/80 mt-1">
                    {gatewayMode === "cashfree_sandbox"
                      ? "Choose UPI, Credit/Debit Card, or Net Banking to launch Cashfree Sandbox Hosted Redirect Checkout."
                      : "Select UPI, Card, or Net Banking for clearly labelled Demo Checkout simulation. Never enter real sensitive credentials."}
                  </p>
                </div>

                {/* GROUP 1: UPI */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-[#16B8B0]/20 border border-[#16B8B0]/40 text-[10px] font-mono uppercase text-[#7EEAE4]">
                      UPI
                    </span>
                    <span className="text-xs font-medium text-[#E8CBD8]">
                      Instant UPI Apps, Custom Handle &amp; QR Preview
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {UPI_OPTIONS.map((opt) => {
                      const active = selectedMethod === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`method-${opt.id}`}
                          onClick={() => {
                            setSelectedMethod(opt.id);
                            setCheckoutNotice(null);
                            if (opt.id === "upi_qr" && gatewayMode === "demo_mode") {
                              const currentPlan = getAttemptPlan();
                              const stale =
                                !demoQrSession ||
                                demoQrSession.methodId !== "upi_qr" ||
                                demoQrSession.paymentPlan !== currentPlan ||
                                qrRemainingSec <= 0;
                              if (stale) {
                                void createDemoSession("upi_qr");
                              }
                            }
                          }}
                          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                            active
                              ? `bg-gradient-to-br ${opt.accent} ring-1 ring-[#FF9FC7]/60 shadow-[0_10px_25px_rgba(22,184,176,0.16)]`
                              : "bg-white/[0.03] border-white/12 hover:border-white/30"
                          }`}
                        >
                          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center font-mono font-bold text-[11px] text-[#FFFDFE] flex-shrink-0">
                            {opt.badge}
                          </div>
                          <div className="min-w-0">
                            <span className="font-semibold text-sm text-[#FFFDFE] block">
                              {opt.label}
                            </span>
                            <span className="text-[11px] text-[#E8CBD8]/75 block mt-0.5 leading-snug">
                              {opt.description}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Dynamic Other UPI Apps Picker */}
                  {selectedMethod === "upi_other" && (
                    <div
                      data-testid="panel-upi-other"
                      className="p-4 rounded-2xl bg-black/40 border border-purple-400/35 space-y-2.5 animate-in fade-in duration-200"
                    >
                      <span className="block text-[11px] font-mono uppercase text-[#FF9FC7]">
                        Choose Another UPI App (No PIN Required)
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {OTHER_UPI_APPS.map((appName) => {
                          const picked = selectedOtherUpiApp === appName;
                          return (
                            <button
                              key={appName}
                              type="button"
                              onClick={() => setSelectedOtherUpiApp(appName)}
                              className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                                picked
                                  ? "bg-[#FF9FC7]/20 border-[#FF9FC7] text-[#FFFDFE]"
                                  : "bg-white/[0.04] border-white/15 text-[#E8CBD8] hover:border-white/30"
                              }`}
                            >
                              {appName}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Dynamic UPI ID Input */}
                  {selectedMethod === "upi_id" && (
                    <div
                      data-testid="panel-upi-id"
                      className="p-4 rounded-2xl bg-black/40 border border-[#FF9FC7]/35 space-y-2 animate-in fade-in duration-200"
                    >
                      <label
                        htmlFor="demo-upi-input"
                        className="block text-[11px] font-mono uppercase text-[#FF9FC7]"
                      >
                        Demo UPI Handle (Illustrative Only — No PIN Required)
                      </label>
                      <input
                        id="demo-upi-input"
                        type="text"
                        value={demoUpiId}
                        onChange={(e) => setDemoUpiId(e.target.value)}
                        placeholder="traveller.demo@upi"
                        className="w-full rounded-xl bg-white/[0.06] border border-white/20 focus:border-[#16B8B0] px-4 py-2.5 text-sm text-[#FFFDFE] font-mono outline-none"
                      />
                    </div>
                  )}

                  {/* Dynamic Demo QR Simulator Panel */}
                  {selectedMethod === "upi_qr" && (
                    <div
                      data-testid="panel-upi-qr"
                      className="p-5 rounded-2xl bg-black/50 border border-[#16B8B0]/45 space-y-4 animate-in fade-in duration-200"
                    >
                      {qrLoading && !demoQrSession ? (
                        <div className="py-6 text-center text-xs font-mono text-[#7EEAE4]">
                          Generating unique Tripora Simulator QR code...
                        </div>
                      ) : demoQrSession ? (
                        <div className="flex flex-col sm:flex-row items-center gap-5">
                          <div className="p-3 rounded-2xl bg-white flex-shrink-0 shadow-xl">
                            <Image
                              src={demoQrSession.qrDataUrl}
                              alt="Tripora Demo Payment Simulator QR Code"
                              width={156}
                              height={156}
                              unoptimized
                              className="w-36 h-36 rounded-lg"
                              data-testid="demo-qr-image"
                            />
                          </div>
                          <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                              <span className="px-2.5 py-0.5 rounded-full bg-[#16B8B0]/20 border border-[#16B8B0]/50 text-[10px] font-mono uppercase text-[#7EEAE4]">
                                DEMO QR • SCAN TO SIMULATE
                              </span>
                              <span
                                data-testid="checkout-qr-timer"
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono border ${
                                  qrRemainingSec <= 0
                                    ? "bg-rose-500/20 border-rose-400/50 text-rose-200"
                                    : "bg-white/10 border-white/20 text-[#FFD1E3]"
                                }`}
                              >
                                {qrRemainingSec > 0
                                  ? `Expires ${String(Math.floor(qrRemainingSec / 60)).padStart(2, "0")}:${String(qrRemainingSec % 60).padStart(2, "0")}`
                                  : "Session Expired"}
                              </span>
                            </div>
                            <h3 className="font-display font-bold text-base text-[#FFFDFE]">
                              Payable Now: {formatINR(demoQrSession.amountInr)}
                            </h3>
                            <p className="text-[11px] font-mono text-[#E8CBD8]/80 truncate">
                              Ref: {demoQrSession.txnid}
                            </p>
                            <p className="text-xs text-[#E8CBD8]/85 leading-relaxed">
                              Scan this QR on a second phone to open the <strong>Tripora Payment Simulator</strong> (OTP <code className="text-[#7EEAE4]">666999</code>). This page updates automatically.
                            </p>
                            {qrRemainingSec > 0 ? (
                              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#7EEAE4]">
                                  <span className="w-2 h-2 rounded-full bg-[#16B8B0] animate-ping" />
                                  Waiting for simulator submission...
                                </span>
                                <Link
                                  href={`${demoQrSession.simulatorPath}&returnTo=checkout`}
                                  data-testid="open-simulator-from-qr"
                                  className="px-3 py-1.5 rounded-full bg-[#FF9FC7]/20 hover:bg-[#FF9FC7]/35 border border-[#FF9FC7]/50 text-[11px] font-mono uppercase text-[#FFFDFE]"
                                >
                                  Open Simulator Here →
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => void pollDemoSessionStatus(demoQrSession.txnid, true)}
                                  disabled={checkingQrStatus}
                                  className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-mono uppercase text-[#E8CBD8] cursor-pointer"
                                >
                                  {checkingQrStatus ? "Checking..." : "Check Status"}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void createDemoSession("upi_qr")}
                                className="btn-tripora-cta !py-2 !px-4 !text-[11px] cursor-pointer"
                              >
                                Generate Fresh Demo QR →
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="text-center py-4 space-y-2">
                          <p className="text-xs text-[#E8CBD8]">
                            Generate a unique scannable QR code for the Tripora Payment Simulator.
                          </p>
                          <button
                            type="button"
                            onClick={() => void createDemoSession("upi_qr")}
                            className="btn-tripora-cta !py-2.5 !px-5 !text-xs cursor-pointer"
                          >
                            Generate Scannable Demo QR →
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* GROUP 2: CARDS */}
                <div className="space-y-3 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-[#FF9FC7]/20 border border-[#FF9FC7]/40 text-[10px] font-mono uppercase text-[#FFD1E3]">
                      CARDS
                    </span>
                    <span className="text-xs font-medium text-[#E8CBD8]">
                      Credit Card &amp; Debit Card (Safe Demo Presets — Never Enter Real Card/CVV)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        {
                          id: "card_credit" as const,
                          label: "Credit Card",
                          sub: "Visa / Mastercard simulated test cards",
                        },
                        {
                          id: "card_debit" as const,
                          label: "Debit Card",
                          sub: "RuPay / Visa Debit simulated cards",
                        },
                      ] as const
                    ).map((cardOpt) => {
                      const active = selectedMethod === cardOpt.id;
                      return (
                        <button
                          key={cardOpt.id}
                          type="button"
                          data-testid={`method-${cardOpt.id}`}
                          onClick={() => {
                            setSelectedMethod(cardOpt.id);
                            setCheckoutNotice(null);
                          }}
                          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                            active
                              ? "bg-gradient-to-br from-[#FF9FC7]/22 to-[#59416F]/30 border-[#FF9FC7] shadow-[0_10px_25px_rgba(255,159,199,0.18)]"
                              : "bg-white/[0.03] border-white/12 hover:border-white/30"
                          }`}
                        >
                          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center flex-shrink-0 text-[#FFD1E3]">
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                            </svg>
                          </div>
                          <div>
                            <span className="font-semibold text-sm text-[#FFFDFE] block">
                              {cardOpt.label}
                            </span>
                            <span className="text-[11px] text-[#E8CBD8]/75 block mt-0.5">
                              {cardOpt.sub}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {(selectedMethod === "card_credit" || selectedMethod === "card_debit") && (
                    <div
                      data-testid="panel-demo-card"
                      className="p-4 rounded-2xl bg-black/40 border border-[#FF9FC7]/35 space-y-3 animate-in fade-in duration-200"
                    >
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7] block">
                        Select a Simulated Demo Card (No Real PAN / CVV / OTP Collected)
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {DEMO_CARDS[selectedMethod].map((preset) => {
                          const current =
                            selectedMethod === "card_credit"
                              ? selectedCreditPreset
                              : selectedDebitPreset;
                          const isPicked = current === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                selectedMethod === "card_credit"
                                  ? setSelectedCreditPreset(preset.id)
                                  : setSelectedDebitPreset(preset.id)
                              }
                              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                isPicked
                                  ? "bg-[#FF9FC7]/20 border-[#FF9FC7] text-[#FFFDFE]"
                                  : "bg-white/[0.04] border-white/15 text-[#E8CBD8]"
                              }`}
                            >
                              <span className="font-semibold text-xs block">{preset.label}</span>
                              <span className="font-mono text-[11px] text-[#FFD1E3] block mt-0.5">
                                {preset.mask} • Exp {preset.exp}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* GROUP 3: OTHER METHODS — NET BANKING & WALLETS (SIMULATED DEMO) */}
                <div className="space-y-3 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-purple-500/25 border border-purple-300/40 text-[10px] font-mono uppercase text-purple-200">
                      OTHER METHODS (DEMO)
                    </span>
                    <span className="text-xs font-medium text-[#E8CBD8]">
                      Net Banking &amp; Wallets (Simulated — No Passwords or OTP Collected)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      data-testid="method-net_banking"
                      onClick={() => {
                        setSelectedMethod("net_banking");
                        setCheckoutNotice(null);
                      }}
                      className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        selectedMethod === "net_banking"
                          ? "bg-gradient-to-br from-[#59416F]/45 to-[#16B8B0]/25 border-[#16B8B0] shadow-[0_10px_25px_rgba(22,184,176,0.18)]"
                          : "bg-white/[0.03] border-white/12 hover:border-white/30"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-[#7EEAE4] flex-shrink-0">
                          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11m4-11v11m4-11v11m4-11v11m4-11v11" />
                          </svg>
                        </div>
                        <div>
                          <span className="font-semibold text-sm text-[#FFFDFE] block">
                            Net Banking (Demo)
                          </span>
                          <span className="text-[11px] text-[#E8CBD8]/75 block">
                            Simulated Indian banks
                          </span>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="method-wallet"
                      onClick={() => {
                        setSelectedMethod("wallet");
                        setCheckoutNotice(null);
                      }}
                      className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        selectedMethod === "wallet"
                          ? "bg-gradient-to-br from-[#FF9FC7]/25 to-[#59416F]/35 border-[#FF9FC7] shadow-[0_10px_25px_rgba(255,159,199,0.18)]"
                          : "bg-white/[0.03] border-white/12 hover:border-white/30"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-[#FFD1E3] flex-shrink-0">
                          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm14 4h4" />
                          </svg>
                        </div>
                        <div>
                          <span className="font-semibold text-sm text-[#FFFDFE] block">
                            Wallets (Demo)
                          </span>
                          <span className="text-[11px] text-[#E8CBD8]/75 block">
                            Amazon Pay, PhonePe, Paytm, Mobikwik
                          </span>
                        </div>
                      </div>
                    </button>
                  </div>

                  {selectedMethod === "wallet" && (
                    <div
                      data-testid="panel-demo-wallet"
                      className="p-4 rounded-2xl bg-black/40 border border-[#FF9FC7]/35 space-y-2.5 animate-in fade-in duration-200"
                    >
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7]">
                        Choose Simulated Wallet (DEMO)
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {DEMO_WALLETS.map((w) => {
                          const picked = selectedWallet === w;
                          return (
                            <button
                              key={w}
                              type="button"
                              onClick={() => setSelectedWallet(w)}
                              className={`px-3 py-2.5 rounded-xl border text-xs font-semibold text-left transition-all cursor-pointer ${
                                picked
                                  ? "bg-[#FF9FC7]/20 border-[#FF9FC7] text-[#FFFDFE]"
                                  : "bg-white/[0.04] border-white/15 text-[#E8CBD8] hover:border-white/30"
                              }`}
                            >
                              {w}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {selectedMethod === "net_banking" && (
                    <div
                      data-testid="panel-net-banking"
                      className="p-4 rounded-2xl bg-black/40 border border-[#16B8B0]/35 space-y-4 animate-in fade-in duration-200"
                    >
                      <div className="space-y-2">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-[#7EEAE4] block">
                          Popular Bank Options
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {DEMO_BANKS.map((bank) => {
                            const picked = selectedBank === bank.id;
                            return (
                              <button
                                key={bank.id}
                                type="button"
                                onClick={() => setSelectedBank(bank.id)}
                                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                                  picked
                                    ? "bg-[#16B8B0]/20 border-[#16B8B0] text-[#FFFDFE]"
                                    : "bg-white/[0.04] border-white/15 text-[#E8CBD8] hover:border-white/30"
                                }`}
                              >
                                <div>
                                  <span className="font-semibold text-xs block">{bank.id}</span>
                                  <span className="text-[10px] font-mono text-[#E8CBD8]/70">
                                    {bank.tag}
                                  </span>
                                </div>
                                <span className="px-2 py-0.5 rounded bg-white/10 font-mono text-[10px] text-[#FFD1E3]">
                                  {bank.short}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-white/10">
                        <label
                          htmlFor="net-banking-select"
                          className="text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7] block"
                        >
                          Select Bank
                        </label>
                        <select
                          id="net-banking-select"
                          data-testid="net-banking-select"
                          value={selectedBank}
                          onChange={(e) => setSelectedBank(e.target.value)}
                          className="w-full rounded-xl bg-[#140D17] border border-white/20 focus:border-[#16B8B0] px-4 py-2.5 text-sm text-[#FFFDFE] outline-none"
                        >
                          {ALL_NET_BANKS.map((bankName) => (
                            <option key={bankName} value={bankName} className="bg-[#140D17] text-[#FFFDFE]">
                              {bankName}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                {/* Action Strip */}
                <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <Link
                    href={`/bookings/${encodeURIComponent(booking.id)}${tokenQuery}`}
                    className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
                  >
                    ← Back to Booking
                  </Link>

                  <button
                    type="button"
                    data-testid="continue-to-payment-btn"
                    onClick={handleContinueToPayment}
                    className="btn-tripora-cta !py-3.5 !px-7 !text-xs cursor-pointer"
                  >
                    Continue to Payment ({formatINR(activeBreakdown.amountPayableNow)}) →
                  </button>
                </div>
              </section>
            ) : step === "processing" ? (
              <section
                data-testid="checkout-processing-state"
                className="bento-card-glass p-8 sm:p-10 border-[#FF9FC7]/45 text-center space-y-4 animate-in fade-in duration-200"
              >
                <div className="w-12 h-12 mx-auto rounded-full border-2 border-[#FF9FC7]/40 border-t-[#16B8B0] animate-spin" />
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#7EEAE4] block">
                  PROCESSING PAYMENT
                </span>
                <h2 className="font-display font-bold text-2xl text-[#FFFDFE]">
                  {processingLabel}
                </h2>
                <p className="text-xs text-[#E8CBD8]/80 max-w-md mx-auto">
                  Using trusted server-calculated payable amount ({formatINR(activeBreakdown.amountPayableNow)}) for{" "}
                  <strong className="text-[#FFD1E3]">
                    {formatPaymentMethodLabel(selectedMethod)}
                  </strong>
                  .
                </p>
              </section>
            ) : (
              /* STEP 3: Clearly Labelled Demo Checkout Screen (No real bank/card imitation) */
              <section
                data-testid="demo-checkout-confirmation"
                className="bento-card-glass p-6 sm:p-8 border-[#16B8B0]/50 space-y-6 animate-in fade-in duration-200"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/10">
                  <div>
                    <span className="px-3 py-1 rounded-full bg-[#16B8B0]/20 border border-[#16B8B0]/50 text-[10px] font-mono uppercase tracking-widest text-[#7EEAE4] inline-block mb-2">
                      DEMO CHECKOUT SIMULATION • NO FUNDS MOVED
                    </span>
                    <h2 className="font-display font-bold text-2xl text-[#FFFDFE]">
                      Complete Demo Payment Simulation
                    </h2>
                    <p className="text-xs text-[#E8CBD8]/85 mt-1">
                      Selected method:{" "}
                      <strong className="text-[#FFD1E3]">
                        {formatPaymentMethodLabel(selectedMethod)}
                      </strong>{" "}
                      ({getMethodDetail()})
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block">
                      Payable Now (Demo)
                    </span>
                    <span className="font-display font-extrabold text-3xl text-[#FFD1E3]">
                      {formatINR(activeBreakdown.amountPayableNow)}
                    </span>
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-black/45 border border-white/10 space-y-4">
                  {demoQrSession && (
                    <div className="flex flex-col sm:flex-row items-center gap-5 pb-4 border-b border-white/10">
                      <div className="p-2.5 rounded-2xl bg-white flex-shrink-0 shadow-lg">
                        <Image
                          src={demoQrSession.qrDataUrl}
                          alt="Tripora Demo Payment Simulator QR Code"
                          width={140}
                          height={140}
                          unoptimized
                          className="w-32 h-32 rounded-lg"
                          data-testid="confirm-demo-qr-image"
                        />
                      </div>
                      <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
                        <span className="text-[10px] font-mono uppercase tracking-widest text-[#7EEAE4] block">
                          DEMO SIMULATOR SESSION • {demoQrSession.txnid}
                        </span>
                        <p className="text-xs text-[#E8CBD8]/90 leading-relaxed">
                          Scan this QR on a second phone OR open the <strong>Tripora Payment Simulator</strong> on this screen and enter demo OTP <code className="text-[#7EEAE4]">666999</code>.
                        </p>
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                          <Link
                            href={`${demoQrSession.simulatorPath}&returnTo=checkout`}
                            data-testid="launch-tripora-simulator-btn"
                            className="btn-tripora-cta !py-2.5 !px-5 !text-xs"
                          >
                            Launch Tripora Payment Simulator (OTP 666999) →
                          </Link>
                          <button
                            type="button"
                            onClick={() => void pollDemoSessionStatus(demoQrSession.txnid, true)}
                            disabled={checkingQrStatus}
                            className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-mono uppercase text-[#E8CBD8] cursor-pointer"
                          >
                            {checkingQrStatus ? "Checking..." : "Check Status Again"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="text-xs text-[#E8CBD8]/90 leading-relaxed space-y-1">
                    <p>
                      • <strong>Safe Student Demonstration Mode:</strong> No real bank, UPI PSP, or card network is charged.
                    </p>
                    <p>
                      • You can complete the full OTP <strong>666999</strong> flow in the simulator above, or trigger an instant test outcome below:
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    data-testid="demo-simulate-success-btn"
                    disabled={processingOutcome !== null}
                    onClick={() => void handleSimulateOutcome("success")}
                    className="p-4 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-left transition-all cursor-pointer disabled:opacity-60"
                  >
                    <span className="font-display font-bold text-sm text-emerald-200 block">
                      {processingOutcome === "success"
                        ? "Processing..."
                        : "✓ Simulate Success"}
                    </span>
                    <span className="text-[11px] text-emerald-100/80 block mt-1">
                      Marks payment &amp; opens Demo Receipt
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="demo-simulate-pending-btn"
                    disabled={processingOutcome !== null}
                    onClick={() => void handleSimulateOutcome("pending")}
                    className="p-4 rounded-2xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-300/45 text-left transition-all cursor-pointer disabled:opacity-60"
                  >
                    <span className="font-display font-bold text-sm text-amber-200 block">
                      {processingOutcome === "pending"
                        ? "Recording..."
                        : "⏳ Simulate Pending"}
                    </span>
                    <span className="text-[11px] text-amber-100/80 block mt-1">
                      Records awaiting-approval state
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="demo-simulate-failed-btn"
                    disabled={processingOutcome !== null}
                    onClick={() => void handleSimulateOutcome("failed")}
                    className="p-4 rounded-2xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-left transition-all cursor-pointer disabled:opacity-60"
                  >
                    <span className="font-display font-bold text-sm text-rose-200 block">
                      {processingOutcome === "failed"
                        ? "Recording..."
                        : "✕ Simulate Failed"}
                    </span>
                    <span className="text-[11px] text-rose-100/80 block mt-1">
                      Records failure &amp; allows clean retry
                    </span>
                  </button>
                </div>

                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setStep("select");
                      setCheckoutNotice(null);
                    }}
                    className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8] cursor-pointer"
                  >
                    ← Change Payment Method
                  </button>
                  <Link
                    href={`/bookings/${encodeURIComponent(booking.id)}${tokenQuery}`}
                    className="text-xs font-mono text-[#7EEAE4] hover:underline"
                  >
                    View Booking Summary →
                  </Link>
                </div>
              </section>
            )}
          </div>

          {/* RIGHT 5 COLS: Sticky Booking & Amount Summary */}
          <aside className="lg:col-span-5 bento-card-glass p-6 sm:p-7 space-y-5 lg:sticky lg:top-8">
            <div className="flex items-center gap-4 pb-4 border-b border-white/10">
              <div className="relative w-20 h-20 rounded-2xl overflow-hidden border border-white/15 flex-shrink-0">
                <Image
                  src={booking.destination_image}
                  alt={booking.destination_name}
                  fill
                  sizes="88px"
                  className="object-cover"
                />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                  {booking.booking_reference}
                </span>
                <h2 className="font-display font-bold text-lg text-[#FFFDFE] truncate">
                  {booking.trip_title}
                </h2>
                <p className="text-xs font-mono text-[#E8CBD8]/80 mt-0.5">
                  {booking.destination_name} • {booking.traveller_count}{" "}
                  {booking.traveller_count === 1 ? "Guest" : "Guests"}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#E8CBD8]/75">Travel Dates</span>
                <span className="font-mono text-[#FFFDFE]">
                  {booking.departure_date}
                  {booking.return_date ? ` → ${booking.return_date}` : ""}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#E8CBD8]/75">Primary Traveller</span>
                <span className="text-[#FFFDFE] font-medium">
                  {booking.primary_contact.fullName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#E8CBD8]/75">Selected Plan</span>
                <span className="font-mono text-[#7EEAE4]">
                  {formatPaymentPlanLabel(
                    partiallyPaid ? "remaining_balance" : selectedPlan,
                    advancePercent
                  )}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#E8CBD8]/75">Selected Method</span>
                <span className="font-mono text-[#FFD1E3]">
                  {formatPaymentMethodLabel(selectedMethod)}{" "}
                  {gatewayMode === "cashfree_sandbox" ? "(Cashfree Sandbox TEST)" : "(Demo)"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#E8CBD8]/75">Booking Status</span>
                <span className="font-mono text-[#E8CBD8]">
                  {formatBookingStatusLabel(booking.booking_status)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#E8CBD8]/75">Payment Status</span>
                <span className="font-mono text-[#FFD1E3]">
                  {formatPaymentStatusLabel(booking.payment_status)}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-white/10 space-y-2 text-xs">
              <div className="flex justify-between gap-2 font-mono">
                <span className="text-[#E8CBD8]/80">Total Package Amount</span>
                <span className="text-[#FFFDFE] font-semibold">
                  {formatINR(totalAmount)}
                </span>
              </div>
              {amountPaid > 0 && (
                <div className="flex justify-between gap-2 font-mono">
                  <span className="text-emerald-300">Already Paid</span>
                  <span className="text-emerald-200 font-semibold">
                    {formatINR(amountPaid)}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2 font-mono">
                <span className="text-[#E8CBD8]/80">
                  {partiallyPaid ? "Remaining After This Payment" : "Remaining Balance Later"}
                </span>
                <span className="text-[#FFD1E3]">
                  {formatINR(activeBreakdown.remainingBalanceAfterPayment)}
                </span>
              </div>
              <div className="pt-3 mt-1 border-t border-white/15 flex items-baseline justify-between gap-3">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8]">
                  Amount Payable Now
                </span>
                <span
                  data-testid="checkout-summary-payable"
                  className="font-display font-extrabold text-3xl text-[#FFD1E3]"
                >
                  {formatINR(activeBreakdown.amountPayableNow)}
                </span>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default function BookingCheckoutPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip selection:bg-[#FF9FC7] selection:text-[#351D32]">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(22,184,176,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />

      <BookingHeader subtitle="SECURE TRIP PAYMENT CHECKOUT" activeNav="bookings" />

      <Suspense
        fallback={
          <div className="max-w-6xl mx-auto px-6 py-16 text-center text-xs font-mono text-[#E8CBD8]">
            Loading payment selection...
          </div>
        }
      >
        <CheckoutContent bookingId={id} />
      </Suspense>
    </main>
  );
}
