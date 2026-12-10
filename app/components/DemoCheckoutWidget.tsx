"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  calculatePaymentAmounts,
  getAdvancePaymentPercent,
} from "@/lib/booking-pricing";
import type { DestinationVisualTheme } from "@/lib/booking-themes";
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

interface WalletOption {
  id: DemoPaymentMethodId;
  label: string;
  badge: string;
  description: string;
  accent: string;
}

const WALLET_OPTIONS: WalletOption[] = [
  {
    id: "upi_phonepe",
    label: "PhonePe (Demo)",
    badge: "Pe",
    description: "Pay with PhonePe demo wallet",
    accent: "from-[#5F259F]/30 to-[#A855F7]/20 border-[#A855F7]/55",
  },
  {
    id: "upi_gpay",
    label: "Google Pay (Demo)",
    badge: "GPay",
    description: "Pay with Google Pay demo wallet",
    accent: "from-[#4285F4]/25 to-[#34A853]/20 border-[#4285F4]/55",
  },
  {
    id: "upi_paytm",
    label: "Paytm (Demo)",
    badge: "Paytm",
    description: "Pay with Paytm demo wallet",
    accent: "from-[#00BAF2]/25 to-[#002970]/25 border-[#00BAF2]/55",
  },
  {
    id: "wallet",
    label: "Other Wallets (Demo)",
    badge: "W+",
    description: "Amazon Pay or Mobikwik demo wallet",
    accent: "from-[#FF9FC7]/22 to-[#59416F]/30 border-[#FF9FC7]/55",
  },
];

const DEMO_OTHER_WALLETS = [
  "Amazon Pay Wallet (Demo)",
  "Mobikwik Wallet (Demo)",
  "PhonePe Wallet (Demo)",
  "Paytm Wallet (Demo)",
] as const;

const DEMO_CARDS = {
  card_credit: [
    {
      id: "Visa Demo •••• 4242",
      label: "Visa Credit Card (Demo)",
      mask: "•••• •••• •••• 4242",
      exp: "12/29",
    },
    {
      id: "Mastercard Demo •••• 5555",
      label: "Mastercard Credit Card (Demo)",
      mask: "•••• •••• •••• 5555",
      exp: "08/30",
    },
  ],
  card_debit: [
    {
      id: "RuPay Demo •••• 9912",
      label: "RuPay Debit Card (Demo)",
      mask: "•••• •••• •••• 9912",
      exp: "05/29",
    },
    {
      id: "Visa Debit Demo •••• 1111",
      label: "Visa Debit Card (Demo)",
      mask: "•••• •••• •••• 1111",
      exp: "11/28",
    },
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

export interface DemoCheckoutSuccessInfo {
  booking: BookingRecord;
  orderId: string;
  paymentId: string;
  methodId: DemoPaymentMethodId;
}

interface DemoCheckoutWidgetProps {
  booking: BookingRecord;
  accessToken?: string;
  initialPlan?: PaymentPlan;
  pendingTxnParam?: string;
  theme?: DestinationVisualTheme;
  onBookingUpdated?: (booking: BookingRecord) => void;
  onPaymentSuccess?: (info: DemoCheckoutSuccessInfo) => void;
  onBack?: () => void;
  backLabel?: string;
  showSummarySidebar?: boolean;
}

type PaymentCategory = "wallet" | "netbanking" | "cards" | "scan_qr";

export default function DemoCheckoutWidget({
  booking,
  accessToken = "",
  initialPlan,
  pendingTxnParam = "",
  theme,
  onBookingUpdated,
  onPaymentSuccess,
  onBack,
  backLabel = "← Back to Booking",
  showSummarySidebar = true,
}: DemoCheckoutWidgetProps) {
  const router = useRouter();
  const embeddedMode = Boolean(onPaymentSuccess);

  const [gatewayMode, setGatewayMode] = useState<"checking" | "demo_mode" | "unavailable">(
    "checking"
  );
  const [selectedPlan, setSelectedPlan] = useState<PaymentPlan>(
    initialPlan || (booking.payment_plan === "advance" ? "advance" : "full")
  );

  // Null = show the 4 main payment choices cleanly
  const [activeCategory, setActiveCategory] = useState<PaymentCategory | null>(null);
  const [openedQrFromWallet, setOpenedQrFromWallet] = useState(false);

  const [selectedWalletMethod, setSelectedWalletMethod] =
    useState<DemoPaymentMethodId>("upi_phonepe");
  const [selectedOtherWallet, setSelectedOtherWallet] = useState<string>(DEMO_OTHER_WALLETS[0]);
  const [selectedCardType, setSelectedCardType] = useState<"card_credit" | "card_debit">(
    "card_credit"
  );
  const [selectedCreditPreset, setSelectedCreditPreset] = useState<string>(
    DEMO_CARDS.card_credit[0].id
  );
  const [selectedDebitPreset, setSelectedDebitPreset] = useState<string>(
    DEMO_CARDS.card_debit[0].id
  );
  const [selectedBank, setSelectedBank] = useState<string>(DEMO_BANKS[0].id);

  const selectedMethod: DemoPaymentMethodId =
    activeCategory === "scan_qr"
      ? "upi_qr"
      : activeCategory === "netbanking"
        ? "net_banking"
        : activeCategory === "cards"
          ? selectedCardType
          : selectedWalletMethod;

  const [step, setStep] = useState<"select" | "processing" | "confirm_demo">("select");
  const [processingLabel, setProcessingLabel] = useState<string>(
    "Setting up your demo payment..."
  );
  const [processingOutcome, setProcessingOutcome] = useState<DemoPaymentOutcome | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<{
    type: "error" | "pending" | "info";
    text: string;
  } | null>(null);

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
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrRemainingSec, setQrRemainingSec] = useState(0);
  const [checkingQrStatus, setCheckingQrStatus] = useState(false);

  const token = accessToken.trim();
  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";
  const tokenAmp = token ? `&token=${encodeURIComponent(token)}` : "";

  const panelStyle = theme
    ? {
        backgroundColor: theme.cardInnerBg,
        borderColor: theme.cardBorder,
      }
    : undefined;

  useEffect(() => {
    let active = true;
    const checkGateway = async () => {
      try {
        const res = await fetch("/api/payments/status", { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!active) return;
        if (res.ok && json?.demoModeAllowed === false) {
          setGatewayMode("unavailable");
        } else {
          setGatewayMode("demo_mode");
        }
      } catch {
        if (active) setGatewayMode("demo_mode");
      }
    };
    void checkGateway();
    return () => {
      active = false;
    };
  }, []);

  const getMethodDetail = (methodOverride?: DemoPaymentMethodId): string => {
    const active = methodOverride || selectedMethod;
    switch (active) {
      case "upi_phonepe":
        return "PhonePe (Demo)";
      case "upi_gpay":
        return "Google Pay (Demo)";
      case "upi_paytm":
        return "Paytm (Demo)";
      case "wallet":
        return selectedOtherWallet;
      case "net_banking":
        return selectedBank;
      case "card_credit":
        return selectedCreditPreset;
      case "card_debit":
        return selectedDebitPreset;
      case "upi_qr":
        return "Tripora QR Simulator (Demo)";
      default:
        return "Demo Payment";
    }
  };

  const getAttemptPlan = useCallback(() => {
    const amountPaidNow = Math.max(0, Math.round(Number(booking.amount_paid) || 0));
    const isPartially =
      isBookingPartiallyPaid(booking.payment_status) ||
      (amountPaidNow > 0 && amountPaidNow < booking.total_amount);
    return isPartially ? "remaining_balance" : selectedPlan;
  }, [booking, selectedPlan]);

  const createDemoSession = useCallback(
    async (methodOverride?: DemoPaymentMethodId, planOverride?: PaymentPlan) => {
      const targetMethod = methodOverride || selectedMethod;
      const amountPaidNow = Math.max(0, Math.round(Number(booking.amount_paid) || 0));
      const isPartially =
        isBookingPartiallyPaid(booking.payment_status) ||
        (amountPaidNow > 0 && amountPaidNow < booking.total_amount);
      const requestPlan = isPartially
        ? "remaining_balance"
        : planOverride || getAttemptPlan();

      setDemoQrSession(null);
      setQrRemainingSec(0);
      setQrError(null);
      setQrLoading(true);
      setCheckoutNotice(null);

      try {
        const res = await fetch("/api/payments/demo/create-session", {
          method: "POST",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { "x-booking-token": token } : {}),
          },
          body: JSON.stringify({
            bookingId: booking.id,
            paymentPlan: requestPlan,
            methodId: targetMethod,
            methodDetail:
              targetMethod === "upi_phonepe"
                ? "PhonePe (Demo)"
                : targetMethod === "upi_gpay"
                  ? "Google Pay (Demo)"
                  : targetMethod === "upi_paytm"
                    ? "Paytm (Demo)"
                    : targetMethod === "wallet"
                      ? selectedOtherWallet
                      : targetMethod === "net_banking"
                        ? selectedBank
                        : targetMethod === "card_credit"
                          ? selectedCreditPreset
                          : targetMethod === "card_debit"
                            ? selectedDebitPreset
                            : "Tripora QR Simulator",
            accessToken: token || undefined,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.txnid) {
          const errText = json?.error || "Could not start the demo payment session.";
          setQrError(errText);
          setCheckoutNotice({ type: "error", text: errText });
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
        const errText = "Could not connect right now. Please try again.";
        setQrError(errText);
        setCheckoutNotice({ type: "error", text: errText });
        return null;
      } finally {
        setQrLoading(false);
      }
    },
    [
      booking.amount_paid,
      booking.id,
      booking.payment_status,
      booking.total_amount,
      getAttemptPlan,
      selectedBank,
      selectedCreditPreset,
      selectedDebitPreset,
      selectedMethod,
      selectedOtherWallet,
      token,
    ]
  );

  const pollDemoSessionStatus = useCallback(
    async (txnidToCheck: string, manualCheck = false) => {
      if (!txnidToCheck) return;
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
        const latestBooking = (json.booking as BookingRecord | undefined) || booking;
        if (json.booking && onBookingUpdated) {
          onBookingUpdated(latestBooking);
        }

        if (simState === "SUCCESS") {
          if (onPaymentSuccess) {
            onPaymentSuccess({
              booking: latestBooking,
              orderId: txnidToCheck,
              paymentId: json.paymentId || "",
              methodId: demoQrSession?.methodId || selectedMethod,
            });
            return;
          }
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
          if (embeddedMode) {
            setStep("select");
            setDemoQrSession(null);
            setCheckoutNotice({
              type: "error",
              text:
                simState === "USER_DROPPED"
                  ? `DEMO MODE: Payment ${txnidToCheck} was cancelled. Your booking is still saved — choose a payment option to try again.`
                  : `DEMO MODE: Test payment ${txnidToCheck} failed (${json.failureReason || "Declined"}). You can try again anytime.`,
            });
            return;
          }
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
            text: `DEMO MODE: Payment ${txnidToCheck} is still pending in the test simulator. Please finish it there or check again.`,
          });
        } else if (simState === "EXPIRED") {
          setQrRemainingSec(0);
          setCheckoutNotice({
            type: "info",
            text: "This test QR code expired. Click New QR Code to create a fresh one.",
          });
        }
      } catch {
        // Ignore transient poll errors
      } finally {
        if (manualCheck) setCheckingQrStatus(false);
      }
    },
    [
      booking,
      demoQrSession,
      embeddedMode,
      onBookingUpdated,
      onPaymentSuccess,
      router,
      selectedMethod,
      tokenAmp,
    ]
  );

  useEffect(() => {
    if (!demoQrSession) return;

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
  }, [demoQrSession, pollDemoSessionStatus]);

  const handleContinueToPayment = async () => {
    setCheckoutNotice(null);
    if (!activeCategory) {
      setCheckoutNotice({
        type: "error",
        text: "Please choose one of the four payment options (Wallet, Netbanking, Cards, or Scan QR).",
      });
      return;
    }

    if (gatewayMode === "unavailable") {
      setCheckoutNotice({
        type: "error",
        text: "Demo payment mode is disabled under the current setup.",
      });
      return;
    }

    setProcessingLabel(
      `Opening test checkout for ${formatPaymentMethodLabel(selectedMethod)}...`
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
          text: json.error || "Could not finish the test payment. Please try again.",
        });
        setProcessingOutcome(null);
        return;
      }

      const updatedBooking = json.booking as BookingRecord;
      if (onBookingUpdated) onBookingUpdated(updatedBooking);
      setProcessingOutcome(null);

      if (outcome === "success") {
        if (onPaymentSuccess) {
          onPaymentSuccess({
            booking: updatedBooking,
            orderId: json.payment?.order_id || "",
            paymentId: json.payment?.payment_id || "",
            methodId: selectedMethod,
          });
          return;
        }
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
          text: `DEMO MODE: ${formatPaymentMethodLabel(selectedMethod)} payment is marked PENDING (Ref: ${json.payment?.order_id}). No real money was taken — you can try again anytime.`,
        });
        return;
      }

      if (outcome === "user_dropped") {
        if (embeddedMode) {
          setStep("select");
          setDemoQrSession(null);
          setCheckoutNotice({
            type: "info",
            text: `DEMO MODE: You cancelled this test payment (Ref: ${json.payment?.order_id}). Your booking is still saved so you can try again.`,
          });
          return;
        }
        router.push(
          `/bookings/${encodeURIComponent(booking.id)}/payment-failed?mode=demo&outcome=user_dropped&orderId=${encodeURIComponent(
            json.payment?.order_id || ""
          )}&reason=${encodeURIComponent(
            `DEMO MODE: Test ${formatPaymentMethodLabel(selectedMethod)} payment cancelled.`
          )}${tokenAmp}`
        );
        return;
      }

      if (embeddedMode) {
        setStep("select");
        setDemoQrSession(null);
        setCheckoutNotice({
          type: "error",
          text: `DEMO MODE: This test payment failed (Ref: ${json.payment?.order_id}). No money was taken — please try again or pick another option.`,
        });
        return;
      }

      router.push(
        `/bookings/${encodeURIComponent(booking.id)}/payment-failed?mode=demo&outcome=failed&orderId=${encodeURIComponent(
          json.payment?.order_id || ""
        )}&reason=${encodeURIComponent(
          `DEMO MODE: Test ${formatPaymentMethodLabel(selectedMethod)} payment failed.`
        )}${tokenAmp}`
      );
    } catch {
      setCheckoutNotice({
        type: "error",
        text: "Connection error during test payment. Please try again.",
      });
      setProcessingOutcome(null);
    }
  };

  const handleBackFromCategory = () => {
    setCheckoutNotice(null);
    if (activeCategory === "scan_qr" && openedQrFromWallet) {
      setOpenedQrFromWallet(false);
      setActiveCategory("wallet");
      return;
    }
    setOpenedQrFromWallet(false);
    setActiveCategory(null);
  };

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

  if (!isEligible) {
    return (
      <section
        className="bento-card-glass p-8 sm:p-10 text-center space-y-4"
        style={panelStyle}
      >
        <span className="inline-flex px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] font-mono uppercase text-[#FFD1E3]">
          {fullyPaid
            ? "BOOKING ALREADY PAID IN FULL"
            : `BOOKING ${formatBookingStatusLabel(booking.booking_status).toUpperCase()}`}
        </span>
        <h2 className="font-display font-bold text-3xl text-[#FFFDFE]">
          {fullyPaid
            ? `Payment Complete (${formatINR(totalAmount)})`
            : "Payment is closed for this booking"}
        </h2>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {fullyPaid && onPaymentSuccess ? (
            <button
              type="button"
              onClick={() =>
                onPaymentSuccess({
                  booking,
                  orderId: booking.gateway_order_id || "DEMO-PAID",
                  paymentId: booking.gateway_payment_id || "",
                  methodId: selectedMethod,
                })
              }
              className="px-6 py-3 rounded-full font-semibold text-xs uppercase tracking-wider shadow-lg cursor-pointer"
              style={
                theme
                  ? { background: theme.ctaGradient, color: theme.ctaTextColor }
                  : undefined
              }
            >
              Continue to Confirmation →
            </button>
          ) : (
            fullyPaid && (
              <Link
                href={`/bookings/${encodeURIComponent(booking.id)}/payment-success${tokenQuery}`}
                className="btn-tripora-cta !py-3 !px-6 !text-xs"
              >
                View Payment Receipt →
              </Link>
            )
          )}
        </div>
      </section>
    );
  }

  return (
    <div
      className={
        showSummarySidebar
          ? "grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
          : "space-y-6"
      }
    >
      <div className={showSummarySidebar ? "lg:col-span-7 space-y-6" : "space-y-6"}>
        {/* Payment Schedule Selector */}
        <section className="bento-card-glass p-6 sm:p-7 space-y-4" style={panelStyle}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span
                className="text-[10px] font-mono uppercase tracking-widest"
                style={{ color: theme ? theme.accentSoft : "#FF9FC7" }}
              >
                AMOUNT TO PAY
              </span>
              <h3 className="font-display font-bold text-xl text-[#FFFDFE] mt-0.5">
                {partiallyPaid ? "Pay Remaining Balance" : "Choose How Much to Pay"}
              </h3>
            </div>
            <span
              className="text-[11px] font-mono"
              style={{ color: theme ? theme.accentColor : "#7EEAE4" }}
            >
              Total Trip Cost: {formatINR(totalAmount)}
            </span>
          </div>

          {partiallyPaid ? (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-300/40 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div>
                <span className="font-semibold text-amber-200 block">
                  Advance Paid: {formatINR(amountPaid)}
                </span>
                <span className="text-[#E8CBD8]/80 font-mono text-[11px]">
                  Remaining amount to complete {formatINR(totalAmount)}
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
                  if (activeCategory === "scan_qr" && gatewayMode === "demo_mode") {
                    void createDemoSession("upi_qr", "full");
                  }
                }}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  selectedPlan === "full"
                    ? "bg-white/10 shadow-[0_0_24px_rgba(255,159,199,0.2)]"
                    : "bg-white/[0.03] border-white/15 hover:border-white/30"
                }`}
                style={
                  selectedPlan === "full"
                    ? {
                        borderColor: theme ? theme.accentColor : "#FF9FC7",
                        backgroundColor: theme ? theme.navActiveBg : undefined,
                      }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#FFFDFE]">Full Payment (100%)</span>
                  <span
                    className="font-mono font-bold text-sm"
                    style={{ color: theme ? theme.accentColor : "#FFD1E3" }}
                  >
                    {formatINR(fullBreakdown.amountPayableNow)}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-[#E8CBD8]/80 mt-1.5">
                  Pay everything now • Balance later: ₹0
                </p>
              </button>

              <button
                type="button"
                data-testid="checkout-plan-advance"
                disabled={step !== "select"}
                onClick={() => {
                  setSelectedPlan("advance");
                  if (activeCategory === "scan_qr" && gatewayMode === "demo_mode") {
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
                    {advancePercent}% Advance Now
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
                `DEMO MODE: Payment ${pendingTxnParam} is still pending. Check status again or try another option.`}
            </span>
            {pendingTxnParam && (
              <button
                type="button"
                onClick={() => void pollDemoSessionStatus(pendingTxnParam, true)}
                disabled={checkingQrStatus}
                className="px-3 py-1.5 rounded-full bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/50 text-[11px] font-mono uppercase text-amber-100 cursor-pointer flex-shrink-0"
              >
                {checkingQrStatus ? "Checking..." : "Check Status"}
              </button>
            )}
          </div>
        )}

        {/* Payment Choices OR Processing OR Demo Simulation Screen */}
        {step === "select" ? (
          <section
            data-testid="payment-method-selector"
            className="bento-card-glass p-6 sm:p-7 space-y-6"
            style={panelStyle}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span
                  className="text-[10px] font-mono uppercase tracking-widest"
                  style={{ color: theme ? theme.accentSoft : "#FF9FC7" }}
                >
                  TRIPORA DEMO PAYMENT (TEST ONLY)
                </span>
                <h3 className="font-display font-bold text-2xl text-[#FFFDFE] mt-0.5">
                  {activeCategory === null
                    ? "Choose a Payment Method"
                    : activeCategory === "wallet"
                      ? "Wallet Options (Demo)"
                      : activeCategory === "netbanking"
                        ? "Netbanking (Demo)"
                        : activeCategory === "cards"
                          ? "Cards (Demo)"
                          : "Scan QR (Demo Simulator)"}
                </h3>
                <p className="text-xs text-[#E8CBD8]/85 mt-1">
                  This is a student demo checkout — no real money is taken and you never enter real PINs, CVVs, or passwords.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#16B8B0]/15 border border-[#16B8B0]/45 text-[10px] font-mono uppercase text-[#7EEAE4]">
                DEMO MODE
              </span>
            </div>

            {/* INITIAL SCREEN: EXACTLY FOUR PAYMENT CHOICES */}
            {activeCategory === null && (
              <div data-testid="payment-main-choices" className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <button
                  type="button"
                  data-testid="payment-category-wallet"
                  onClick={() => {
                    setOpenedQrFromWallet(false);
                    setActiveCategory("wallet");
                    setCheckoutNotice(null);
                  }}
                  className="p-4 rounded-2xl border bg-white/[0.04] border-white/15 hover:border-white/45 text-left transition-all cursor-pointer flex items-start gap-3.5 group"
                >
                  <div className="w-11 h-11 rounded-xl bg-white/12 border border-white/25 flex items-center justify-center text-[#FFD1E3] flex-shrink-0">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm14 4h4" />
                    </svg>
                  </div>
                  <div>
                    <span className="font-display font-bold text-base text-[#FFFDFE] block group-hover:text-white">
                      Wallet
                    </span>
                    <span className="text-[11px] text-[#E8CBD8]/80 block mt-0.5">
                      PhonePe, Google Pay, other wallets &amp; Scan QR (Demo)
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="payment-category-netbanking"
                  onClick={() => {
                    setOpenedQrFromWallet(false);
                    setActiveCategory("netbanking");
                    setCheckoutNotice(null);
                  }}
                  className="p-4 rounded-2xl border bg-white/[0.04] border-white/15 hover:border-white/45 text-left transition-all cursor-pointer flex items-start gap-3.5 group"
                >
                  <div className="w-11 h-11 rounded-xl bg-white/12 border border-white/25 flex items-center justify-center text-[#7EEAE4] flex-shrink-0">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11m4-11v11m4-11v11m4-11v11m4-11v11" />
                    </svg>
                  </div>
                  <div>
                    <span className="font-display font-bold text-base text-[#FFFDFE] block group-hover:text-white">
                      Netbanking
                    </span>
                    <span className="text-[11px] text-[#E8CBD8]/80 block mt-0.5">
                      Choose a demo bank (Demo)
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="payment-category-cards"
                  onClick={() => {
                    setOpenedQrFromWallet(false);
                    setActiveCategory("cards");
                    setCheckoutNotice(null);
                  }}
                  className="p-4 rounded-2xl border bg-white/[0.04] border-white/15 hover:border-white/45 text-left transition-all cursor-pointer flex items-start gap-3.5 group"
                >
                  <div className="w-11 h-11 rounded-xl bg-white/12 border border-white/25 flex items-center justify-center text-[#FFD1E3] flex-shrink-0">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                    </svg>
                  </div>
                  <div>
                    <span className="font-display font-bold text-base text-[#FFFDFE] block group-hover:text-white">
                      Cards
                    </span>
                    <span className="text-[11px] text-[#E8CBD8]/80 block mt-0.5">
                      Test Credit &amp; Debit card presets (Demo)
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="payment-category-scan-qr"
                  onClick={() => {
                    setOpenedQrFromWallet(false);
                    setActiveCategory("scan_qr");
                    setCheckoutNotice(null);
                    if (gatewayMode !== "unavailable" && !qrLoading) {
                      void createDemoSession("upi_qr");
                    }
                  }}
                  className="p-4 rounded-2xl border bg-white/[0.04] border-white/15 hover:border-[#16B8B0]/70 text-left transition-all cursor-pointer flex items-start gap-3.5 group"
                >
                  <div className="w-11 h-11 rounded-xl bg-white/12 border border-white/25 flex items-center justify-center font-mono font-bold text-xs text-[#7EEAE4] flex-shrink-0">
                    QR
                  </div>
                  <div>
                    <span className="font-display font-bold text-base text-[#FFFDFE] block group-hover:text-white">
                      Scan QR
                    </span>
                    <span className="text-[11px] text-[#E8CBD8]/80 block mt-0.5">
                      Open Tripora QR simulator (Demo OTP 666999)
                    </span>
                  </div>
                </button>
              </div>
            )}

            {/* WALLET VIEW (Hides Netbanking & Cards, includes PhonePe, Google Pay, Other Wallets + Scan QR) */}
            {activeCategory === "wallet" && (
              <div data-testid="panel-wallet-options" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="payment-back-to-choices-btn"
                    onClick={handleBackFromCategory}
                    className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-[11px] font-mono uppercase text-[#FFFDFE] cursor-pointer"
                  >
                    ← Back to 4 Payment Choices
                  </button>
                  <span className="text-[10px] font-mono text-[#7EEAE4]">
                    Demo Wallets • No Real Charge
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {WALLET_OPTIONS.map((opt) => {
                    const active = selectedWalletMethod === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`method-${opt.id}`}
                        onClick={() => {
                          setSelectedWalletMethod(opt.id);
                          setCheckoutNotice(null);
                        }}
                        className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                          active
                            ? `bg-gradient-to-br ${opt.accent} ring-1 ring-white/40 shadow-lg`
                            : "bg-white/[0.04] border-white/15 hover:border-white/35"
                        }`}
                      >
                        <div className="w-10 h-10 rounded-xl bg-white/12 border border-white/20 flex items-center justify-center font-mono font-bold text-[11px] text-[#FFFDFE] flex-shrink-0">
                          {opt.badge}
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold text-sm text-[#FFFDFE] block">
                            {opt.label}
                          </span>
                          <span className="text-[11px] text-[#E8CBD8]/80 block mt-0.5 leading-snug">
                            {opt.description}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedWalletMethod === "wallet" && (
                  <div
                    data-testid="panel-demo-wallet"
                    className="p-4 rounded-2xl bg-black/35 border border-white/15 space-y-2.5"
                  >
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#FFD1E3]">
                      Pick a Demo Wallet
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {DEMO_OTHER_WALLETS.map((w) => {
                        const picked = selectedOtherWallet === w;
                        return (
                          <button
                            key={w}
                            type="button"
                            onClick={() => setSelectedOtherWallet(w)}
                            className={`px-3 py-2.5 rounded-xl border text-xs font-semibold text-left transition-all cursor-pointer ${
                              picked
                                ? "bg-white/15 border-[#F4D08A] text-[#FFFDFE]"
                                : "bg-white/[0.04] border-white/15 text-[#E8CBD8] hover:border-white/35"
                            }`}
                          >
                            {w}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Scan QR option inside Wallet view */}
                <button
                  type="button"
                  data-testid="wallet-open-qr-simulator-btn"
                  onClick={() => {
                    setOpenedQrFromWallet(true);
                    setActiveCategory("scan_qr");
                    setCheckoutNotice(null);
                    if (gatewayMode !== "unavailable" && !qrLoading) {
                      void createDemoSession("upi_qr");
                    }
                  }}
                  className="w-full p-4 rounded-2xl bg-[#16B8B0]/14 hover:bg-[#16B8B0]/24 border border-[#16B8B0]/45 text-left flex items-center justify-between gap-3 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/12 border border-white/20 flex items-center justify-center font-mono font-bold text-xs text-[#7EEAE4] flex-shrink-0">
                      QR
                    </div>
                    <div>
                      <span className="font-semibold text-sm text-[#FFFDFE] block">
                        Or Pay with Scan QR (Demo Simulator)
                      </span>
                      <span className="text-[11px] text-[#E8CBD8]/80 block">
                        Scan on a second phone or open Tripora test simulator
                      </span>
                    </div>
                  </div>
                  <span className="text-xs font-mono uppercase text-[#7EEAE4]">
                    Open QR →
                  </span>
                </button>
              </div>
            )}

            {/* NETBANKING VIEW */}
            {activeCategory === "netbanking" && (
              <div data-testid="panel-net-banking" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="payment-back-to-choices-btn"
                    onClick={handleBackFromCategory}
                    className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-[11px] font-mono uppercase text-[#FFFDFE] cursor-pointer"
                  >
                    ← Back to 4 Payment Choices
                  </button>
                  <span className="text-[10px] font-mono text-[#7EEAE4]">
                    Demo Bank Selection • No Login Required
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-black/35 border border-[#16B8B0]/35 space-y-4">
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
                              {bank.tag} (Demo)
                            </span>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-white/10 font-mono text-[10px] text-[#FFD1E3]">
                            {bank.short}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    <label
                      htmlFor="net-banking-select"
                      className="text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7] block"
                    >
                      More Demo Banks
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
              </div>
            )}

            {/* CARDS VIEW */}
            {activeCategory === "cards" && (
              <div data-testid="panel-demo-card" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="payment-back-to-choices-btn"
                    onClick={handleBackFromCategory}
                    className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-[11px] font-mono uppercase text-[#FFFDFE] cursor-pointer"
                  >
                    ← Back to 4 Payment Choices
                  </button>
                  <span className="text-[10px] font-mono text-[#FFD1E3]">
                    Test Card Presets • No Real Card or CVV
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    data-testid="method-card_credit"
                    onClick={() => setSelectedCardType("card_credit")}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      selectedCardType === "card_credit"
                        ? "bg-[#FF9FC7]/20 border-[#FF9FC7] text-[#FFFDFE]"
                        : "bg-white/[0.04] border-white/15 text-[#E8CBD8]"
                    }`}
                  >
                    <span className="font-semibold text-xs block">Credit Card (Demo)</span>
                    <span className="text-[10px] text-[#E8CBD8]/75">Visa / Mastercard test</span>
                  </button>
                  <button
                    type="button"
                    data-testid="method-card_debit"
                    onClick={() => setSelectedCardType("card_debit")}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      selectedCardType === "card_debit"
                        ? "bg-[#FF9FC7]/20 border-[#FF9FC7] text-[#FFFDFE]"
                        : "bg-white/[0.04] border-white/15 text-[#E8CBD8]"
                    }`}
                  >
                    <span className="font-semibold text-xs block">Debit Card (Demo)</span>
                    <span className="text-[10px] text-[#E8CBD8]/75">RuPay / Visa test</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {DEMO_CARDS[selectedCardType].map((preset) => {
                    const current =
                      selectedCardType === "card_credit"
                        ? selectedCreditPreset
                        : selectedDebitPreset;
                    const isPicked = current === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          selectedCardType === "card_credit"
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

            {/* SCAN QR — TRIPORA DEMO QR SIMULATOR */}
            {activeCategory === "scan_qr" && (
              <div data-testid="panel-upi-qr" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="payment-back-to-choices-btn"
                    onClick={handleBackFromCategory}
                    className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-[11px] font-mono uppercase text-[#FFFDFE] cursor-pointer"
                  >
                    {openedQrFromWallet ? "← Back to Wallet Options" : "← Back to 4 Payment Choices"}
                  </button>
                  <span className="text-[10px] font-mono text-[#7EEAE4]">
                    Tripora QR Simulator (Demo)
                  </span>
                </div>

                <div className="p-5 rounded-2xl bg-black/45 border border-[#16B8B0]/50 space-y-4">
                  {qrLoading ? (
                    <div
                      data-testid="qr-loading-indicator"
                      className="py-8 flex flex-col items-center justify-center gap-3 text-center"
                    >
                      <div className="w-8 h-8 rounded-full border-2 border-[#FF9FC7]/35 border-t-[#16B8B0] animate-spin" />
                      <span className="text-xs font-mono text-[#7EEAE4]">
                        Creating your test QR code...
                      </span>
                    </div>
                  ) : qrError ? (
                    <div
                      role="alert"
                      data-testid="qr-panel-error"
                      className="p-4 rounded-xl bg-rose-500/20 border border-rose-400/50 text-center space-y-3"
                    >
                      <p className="text-xs font-mono text-rose-100">{qrError}</p>
                      <button
                        type="button"
                        data-testid="retry-demo-qr-btn"
                        onClick={() => void createDemoSession("upi_qr")}
                        className="btn-tripora-cta !py-2 !px-4 !text-[11px] cursor-pointer"
                      >
                        Try Again →
                      </button>
                    </div>
                  ) : demoQrSession ? (
                    <div className="flex flex-col sm:flex-row items-center gap-5">
                      <div className="p-3 rounded-2xl bg-white flex-shrink-0 shadow-xl">
                        <Image
                          key={demoQrSession.txnid}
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
                            DEMO QR ONLY (NOT REAL UPI)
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
                              : "QR Expired"}
                          </span>
                        </div>
                        <h4 className="font-display font-bold text-base text-[#FFFDFE]">
                          Amount: {formatINR(demoQrSession.amountInr)}
                        </h4>
                        <p className="text-[11px] font-mono text-[#E8CBD8]/80 truncate">
                          Test ID: {demoQrSession.txnid}
                        </p>
                        <p className="text-xs text-[#E8CBD8]/85 leading-relaxed">
                          Scan on a phone OR open{" "}
                          <strong>Tripora Payment Simulator</strong> (Demo OTP{" "}
                          <code className="text-[#7EEAE4]">666999</code>). This page updates automatically.
                        </p>
                        {qrRemainingSec > 0 ? (
                          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#7EEAE4]">
                              <span className="w-2 h-2 rounded-full bg-[#16B8B0] animate-ping" />
                              Waiting for test payment...
                            </span>
                            <Link
                              href={`${demoQrSession.simulatorPath}${embeddedMode ? "" : "&returnTo=checkout"}`}
                              target={embeddedMode ? "_blank" : undefined}
                              rel={embeddedMode ? "noopener noreferrer" : undefined}
                              data-testid="open-simulator-from-qr"
                              className="px-3 py-1.5 rounded-full bg-[#FF9FC7]/20 hover:bg-[#FF9FC7]/35 border border-[#FF9FC7]/50 text-[11px] font-mono uppercase text-[#FFFDFE]"
                            >
                              {embeddedMode ? "Open Simulator (New Tab) ↗" : "Open Simulator Here →"}
                            </Link>
                            <button
                              type="button"
                              onClick={() => void pollDemoSessionStatus(demoQrSession.txnid, true)}
                              disabled={checkingQrStatus}
                              className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-mono uppercase text-[#E8CBD8] cursor-pointer"
                            >
                              {checkingQrStatus ? "Checking..." : "Check Status"}
                            </button>
                            <button
                              type="button"
                              data-testid="refresh-demo-qr-btn"
                              onClick={() => void createDemoSession("upi_qr")}
                              disabled={qrLoading}
                              className="px-3 py-1.5 rounded-full bg-[#16B8B0]/15 hover:bg-[#16B8B0]/30 border border-[#16B8B0]/45 text-[11px] font-mono uppercase text-[#7EEAE4] cursor-pointer"
                            >
                              {qrLoading ? "Creating..." : "New QR Code"}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void createDemoSession("upi_qr")}
                            className="btn-tripora-cta !py-2 !px-4 !text-[11px] cursor-pointer"
                          >
                            Create New Test QR →
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-4 space-y-2">
                      <p className="text-xs text-[#E8CBD8]">
                        Create a test QR code for the Tripora Payment Simulator.
                      </p>
                      <button
                        type="button"
                        onClick={() => void createDemoSession("upi_qr")}
                        className="btn-tripora-cta !py-2.5 !px-5 !text-xs cursor-pointer"
                      >
                        Show Test QR Code →
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Action Strip */}
            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              {onBack ? (
                <button
                  type="button"
                  onClick={onBack}
                  className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8] cursor-pointer"
                >
                  {backLabel}
                </button>
              ) : (
                <Link
                  href={`/bookings/${encodeURIComponent(booking.id)}${tokenQuery}`}
                  className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
                >
                  {backLabel}
                </Link>
              )}

              <button
                type="button"
                data-testid="continue-to-payment-btn"
                disabled={!activeCategory}
                onClick={() => void handleContinueToPayment()}
                className="px-7 py-3.5 rounded-full font-semibold text-xs uppercase tracking-wider shadow-lg hover:brightness-105 transition-all disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                style={
                  theme
                    ? { background: theme.ctaGradient, color: theme.ctaTextColor }
                    : undefined
                }
              >
                {activeCategory
                  ? `Continue to Demo Checkout (${formatINR(activeBreakdown.amountPayableNow)}) →`
                  : "Pick a Payment Method Above"}
              </button>
            </div>
          </section>
        ) : step === "processing" ? (
          <section
            data-testid="checkout-processing-state"
            className="bento-card-glass p-8 sm:p-10 text-center space-y-4"
            style={panelStyle}
          >
            <div className="w-12 h-12 mx-auto rounded-full border-2 border-[#FF9FC7]/40 border-t-[#16B8B0] animate-spin" />
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#7EEAE4] block">
              SETTING UP TEST PAYMENT
            </span>
            <h3 className="font-display font-bold text-2xl text-[#FFFDFE]">
              {processingLabel}
            </h3>
            <p className="text-xs text-[#E8CBD8]/80 max-w-md mx-auto">
              Total amount ({formatINR(activeBreakdown.amountPayableNow)}) for{" "}
              <strong className="text-[#FFD1E3]">
                {formatPaymentMethodLabel(selectedMethod)}
              </strong>
              .
            </p>
          </section>
        ) : (
          /* Demo Checkout Simulation + Simulator QR + All 4 Outcomes */
          <section
            data-testid="demo-checkout-confirmation"
            className="bento-card-glass p-6 sm:p-8 space-y-6"
            style={panelStyle}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/10">
              <div>
                <span className="px-3 py-1 rounded-full bg-[#16B8B0]/20 border border-[#16B8B0]/50 text-[10px] font-mono uppercase tracking-widest text-[#7EEAE4] inline-block mb-2">
                  DEMO CHECKOUT • NO REAL MONEY MOVED
                </span>
                <h3 className="font-display font-bold text-2xl text-[#FFFDFE]">
                  Finish Test Payment
                </h3>
                <p className="text-xs text-[#E8CBD8]/85 mt-1">
                  Chosen method:{" "}
                  <strong className="text-[#FFD1E3]">
                    {formatPaymentMethodLabel(selectedMethod)}
                  </strong>{" "}
                  ({getMethodDetail()})
                </p>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block">
                  Amount (Demo)
                </span>
                <span
                  className="font-display font-extrabold text-3xl"
                  style={{ color: theme ? theme.accentColor : "#FFD1E3" }}
                >
                  {formatINR(activeBreakdown.amountPayableNow)}
                </span>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-black/45 border border-white/10 space-y-4">
              {qrLoading ? (
                <div
                  data-testid="confirm-qr-loading-indicator"
                  className="py-6 pb-4 border-b border-white/10 flex flex-col items-center justify-center gap-3 text-center"
                >
                  <div className="w-8 h-8 rounded-full border-2 border-[#FF9FC7]/35 border-t-[#16B8B0] animate-spin" />
                  <span className="text-xs font-mono text-[#7EEAE4]">
                    Creating test QR session...
                  </span>
                </div>
              ) : qrError ? (
                <div
                  role="alert"
                  data-testid="confirm-qr-panel-error"
                  className="p-4 rounded-xl bg-rose-500/20 border border-rose-400/50 text-center space-y-3"
                >
                  <p className="text-xs font-mono text-rose-100">{qrError}</p>
                  <button
                    type="button"
                    data-testid="confirm-retry-demo-qr-btn"
                    onClick={() => void createDemoSession(selectedMethod)}
                    className="btn-tripora-cta !py-2 !px-4 !text-[11px] cursor-pointer"
                  >
                    Try Again →
                  </button>
                </div>
              ) : (
                demoQrSession && (
                  <div className="flex flex-col sm:flex-row items-center gap-5 pb-4 border-b border-white/10">
                    <div className="p-2.5 rounded-2xl bg-white flex-shrink-0 shadow-lg">
                      <Image
                        key={demoQrSession.txnid}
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
                        DEMO SIMULATOR • {demoQrSession.txnid}
                      </span>
                      <p className="text-xs text-[#E8CBD8]/90 leading-relaxed">
                        Scan on a second phone OR open the{" "}
                        <strong>Tripora Payment Simulator</strong> with demo OTP{" "}
                        <code className="text-[#7EEAE4]">666999</code>.
                      </p>
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                        <Link
                          href={`${demoQrSession.simulatorPath}${embeddedMode ? "" : "&returnTo=checkout"}`}
                          target={embeddedMode ? "_blank" : undefined}
                          rel={embeddedMode ? "noopener noreferrer" : undefined}
                          data-testid="launch-tripora-simulator-btn"
                          className="px-4 py-2 rounded-full font-semibold text-xs shadow-md"
                          style={
                            theme
                              ? { background: theme.ctaGradient, color: theme.ctaTextColor }
                              : undefined
                          }
                        >
                          Open Simulator (OTP 666999) {embeddedMode ? "↗" : "→"}
                        </Link>
                        <button
                          type="button"
                          onClick={() => void pollDemoSessionStatus(demoQrSession.txnid, true)}
                          disabled={checkingQrStatus}
                          className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-mono uppercase text-[#E8CBD8] cursor-pointer"
                        >
                          {checkingQrStatus ? "Checking..." : "Check Status"}
                        </button>
                        <button
                          type="button"
                          data-testid="confirm-refresh-demo-qr-btn"
                          onClick={() => void createDemoSession(selectedMethod)}
                          disabled={qrLoading}
                          className="px-4 py-2 rounded-full bg-[#16B8B0]/15 hover:bg-[#16B8B0]/30 border border-[#16B8B0]/45 text-[11px] font-mono uppercase text-[#7EEAE4] cursor-pointer"
                        >
                          {qrLoading ? "Creating..." : "New QR Code"}
                        </button>
                      </div>
                    </div>
                  </div>
                )
              )}
              <div className="text-xs text-[#E8CBD8]/90 leading-relaxed space-y-1">
                <p>
                  • <strong>Demo Mode Notice:</strong> No real bank, card, or UPI payment happens here.
                </p>
                <p>
                  • Enter OTP <strong>666999</strong> in the simulator above, or pick a test result below:
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <button
                type="button"
                data-testid="demo-simulate-success-btn"
                disabled={processingOutcome !== null}
                onClick={() => void handleSimulateOutcome("success")}
                className="p-4 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-left transition-all cursor-pointer disabled:opacity-60"
              >
                <span className="font-display font-bold text-sm text-emerald-200 block">
                  {processingOutcome === "success" ? "Saving..." : "✓ SUCCESS"}
                </span>
                <span className="text-[11px] text-emerald-100/80 block mt-1">
                  Confirm test payment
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
                  {processingOutcome === "pending" ? "Saving..." : "⏳ PENDING"}
                </span>
                <span className="text-[11px] text-amber-100/80 block mt-1">
                  Keep waiting for payment
                </span>
              </button>

              <button
                type="button"
                data-testid="demo-simulate-dropped-btn"
                disabled={processingOutcome !== null}
                onClick={() => void handleSimulateOutcome("user_dropped")}
                className="p-4 rounded-2xl bg-indigo-500/18 hover:bg-indigo-500/28 border border-indigo-300/45 text-left transition-all cursor-pointer disabled:opacity-60"
              >
                <span className="font-display font-bold text-sm text-indigo-200 block">
                  {processingOutcome === "user_dropped" ? "Saving..." : "↩ USER_DROPPED"}
                </span>
                <span className="text-[11px] text-indigo-100/80 block mt-1">
                  Cancel &amp; try again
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
                  {processingOutcome === "failed" ? "Saving..." : "✕ FAILED"}
                </span>
                <span className="text-[11px] text-rose-100/80 block mt-1">
                  Mark failed &amp; retry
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
              {!embeddedMode && (
                <Link
                  href={`/bookings/${encodeURIComponent(booking.id)}${tokenQuery}`}
                  className="text-xs font-mono text-[#7EEAE4] hover:underline"
                >
                  View Booking Summary →
                </Link>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Optional Sticky Booking Summary Sidebar */}
      {showSummarySidebar && (
        <aside
          className="lg:col-span-5 bento-card-glass p-6 sm:p-7 space-y-5 lg:sticky lg:top-8"
          style={panelStyle}
        >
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
              <span
                className="text-[10px] font-mono uppercase tracking-widest block"
                style={{ color: theme ? theme.accentSoft : "#FF9FC7" }}
              >
                {booking.booking_reference}
              </span>
              <h3 className="font-display font-bold text-lg text-[#FFFDFE] truncate">
                {booking.trip_title}
              </h3>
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
              <span className="text-[#E8CBD8]/75">Main Guest</span>
              <span className="text-[#FFFDFE] font-medium">
                {booking.primary_contact.fullName}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#E8CBD8]/75">Payment Plan</span>
              <span className="font-mono text-[#7EEAE4]">
                {formatPaymentPlanLabel(
                  partiallyPaid ? "remaining_balance" : selectedPlan,
                  advancePercent
                )}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#E8CBD8]/75">Method</span>
              <span className="font-mono text-[#FFD1E3]">
                {activeCategory
                  ? `${formatPaymentMethodLabel(selectedMethod)} (Demo)`
                  : "Not chosen yet"}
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
              <span className="text-[#E8CBD8]/80">Total Trip Cost</span>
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
                {partiallyPaid ? "Left After This Payment" : "Pay Later"}
              </span>
              <span className="text-[#FFD1E3]">
                {formatINR(activeBreakdown.remainingBalanceAfterPayment)}
              </span>
            </div>
            <div className="pt-3 mt-1 border-t border-white/15 flex items-baseline justify-between gap-3">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8]">
                Pay Now
              </span>
              <span
                data-testid="checkout-summary-payable"
                className="font-display font-extrabold text-3xl"
                style={{ color: theme ? theme.accentColor : "#FFD1E3" }}
              >
                {formatINR(activeBreakdown.amountPayableNow)}
              </span>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
