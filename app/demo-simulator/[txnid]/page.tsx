"use client";

import React, { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { formatINR, type DemoSimulatorStatus } from "@/lib/booking-types";

interface SimulatorSessionData {
  ok: true;
  txnid: string;
  bookingId: string;
  bookingReference: string;
  tripTitle: string;
  destinationName: string;
  amountInr: number;
  paymentPlan: string;
  paymentMethod: string;
  paymentMethodLabel: string;
  status: string;
  failureCode?: string | null;
  failureReason?: string | null;
  paymentId?: string | null;
  isFinalized: boolean;
  expiresAtIso: string;
  remainingSeconds: number;
}

const STATUS_OPTIONS: Array<{
  value: DemoSimulatorStatus;
  label: string;
  subtitle: string;
  ring: string;
  dot: string;
}> = [
  {
    value: "SUCCESS",
    label: "SUCCESS",
    subtitle: "Simulate verified payment approval & mark booking paid / deposit received",
    ring: "border-emerald-400/60 bg-emerald-500/15 text-emerald-100",
    dot: "bg-emerald-400",
  },
  {
    value: "PENDING",
    label: "PENDING",
    subtitle: "Keep transaction awaiting confirmation without marking booking paid",
    ring: "border-amber-300/60 bg-amber-500/15 text-amber-100",
    dot: "bg-amber-300",
  },
  {
    value: "USER_DROPPED",
    label: "USER_DROPPED",
    subtitle: "Simulate customer exiting/cancelling payment while preserving the booking",
    ring: "border-indigo-300/60 bg-indigo-500/15 text-indigo-100",
    dot: "bg-indigo-300",
  },
  {
    value: "FAILED",
    label: "FAILED",
    subtitle: "Simulate declined payment attempt so customer can safely retry",
    ring: "border-rose-400/60 bg-rose-500/15 text-rose-100",
    dot: "bg-rose-400",
  },
];

function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function SimulatorContent({ txnid }: { txnid: string }) {
  const searchParams = useSearchParams();
  const router = useRouter();

  const sig = searchParams.get("s") || searchParams.get("sig") || "";
  const expParam = Number(searchParams.get("exp") || "0");
  const returnTo = searchParams.get("returnTo") || "";

  const [session, setSession] = useState<SimulatorSessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  const [otp, setOtp] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<DemoSimulatorStatus>("SUCCESS");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    simulatorStatus: DemoSimulatorStatus;
    bookingId: string;
    bookingReference: string;
    txnid: string;
    paymentId: string | null;
    amountInr: number;
    paymentMethodLabel: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const loadSession = async () => {
      try {
        const res = await fetch(
          `/api/payments/demo/simulator?txnid=${encodeURIComponent(txnid)}&s=${encodeURIComponent(sig)}&exp=${encodeURIComponent(String(expParam))}`,
          { cache: "no-store" }
        );
        const json = await res.json().catch(() => null);
        if (!active) return;
        if (!res.ok || !json?.ok) {
          setLoadError(json?.error || "Unable to open demo simulator session.");
          return;
        }
        setSession(json as SimulatorSessionData);
        setRemainingSeconds(Number(json.remainingSeconds || 0));
      } catch {
        if (active) setLoadError("Network error loading demo payment simulator.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadSession();
    return () => {
      active = false;
    };
  }, [expParam, sig, txnid]);

  useEffect(() => {
    if (!session || session.isFinalized || submittedResult) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session, submittedResult]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || submitting || submittedResult) return;

    setSubmitError(null);
    const cleanOtp = otp.trim();
    if (cleanOtp !== "666999") {
      setSubmitError("Invalid demo OTP. Please enter the public test code 666999.");
      return;
    }

    if (remainingSeconds <= 0) {
      setSubmitError("This demo session has expired. Please start a new payment from checkout.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/payments/demo/simulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          txnid,
          sig,
          expMs: expParam,
          otp: cleanOtp,
          simulatorStatus: selectedStatus,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setSubmitError(json?.error || "Unable to submit simulated payment status.");
        setSubmitting(false);
        return;
      }

      if (returnTo === "checkout") {
        let tokenQuery = "";
        try {
          const tk = sessionStorage.getItem(`tripora_booking_token_${session.bookingId}`);
          if (tk) tokenQuery = `&token=${encodeURIComponent(tk)}`;
        } catch {
          // Ignore storage restrictions
        }

        if (selectedStatus === "SUCCESS") {
          router.push(
            `/bookings/${encodeURIComponent(session.bookingId)}/payment-success?mode=demo&orderId=${encodeURIComponent(
              txnid
            )}&paymentId=${encodeURIComponent(
              json.paymentId || ""
            )}&method=${encodeURIComponent(session.paymentMethod)}${tokenQuery}`
          );
          return;
        }
        if (selectedStatus === "PENDING") {
          router.push(
            `/bookings/${encodeURIComponent(session.bookingId)}/checkout?pendingTxnid=${encodeURIComponent(
              txnid
            )}${tokenQuery}`
          );
          return;
        }
        const failOutcome =
          selectedStatus === "USER_DROPPED" ? "user_dropped" : "failed";
        router.push(
          `/bookings/${encodeURIComponent(session.bookingId)}/payment-failed?mode=demo&outcome=${encodeURIComponent(
            failOutcome
          )}&orderId=${encodeURIComponent(txnid)}&reason=${encodeURIComponent(
            json.message || ""
          )}${tokenQuery}`
        );
        return;
      }

      setSubmittedResult({
        simulatorStatus: selectedStatus,
        bookingId: json.bookingId,
        bookingReference: json.bookingReference,
        txnid: json.txnid,
        paymentId: json.paymentId,
        amountInr: json.amountInr,
        paymentMethodLabel: json.paymentMethodLabel,
        message: json.message,
      });
    } catch {
      setSubmitError("Network error submitting payment simulation.");
      setSubmitting(false);
    }
  };

  return (
    <div className="relative z-10 w-full max-w-lg mx-auto px-4 sm:px-6 py-8 sm:py-12">
      {/* Header matching Cashfree-inspired simulator structure with Tripora identity */}
      <header className="mb-6 space-y-3 text-center sm:text-left">
        <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-[#FF9FC7]/35">
          <span className="w-2.5 h-2.5 rounded-full bg-[#FF6FAE] shadow-[0_0_12px_rgba(255,111,174,0.9)]" />
          <span className="font-display font-bold tracking-[0.2em] text-xs text-[#FFFDFE]">
            TRIPORA
          </span>
          <span className="text-[10px] font-mono uppercase text-[#7EEAE4] border-l border-white/15 pl-2">
            DEMO SIMULATOR
          </span>
        </div>

        <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight">
          Payment Simulator
        </h1>
        <p className="text-xs sm:text-sm text-[#E8CBD8]/85 leading-relaxed">
          This is a demo payment simulation service and no actual debit occurs. Select a response to simulate your transaction.
        </p>
      </header>

      {loading ? (
        <div className="bento-card-glass p-10 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full border-2 border-[#FF9FC7]/40 border-t-[#16B8B0] animate-spin" />
          <p className="text-xs font-mono text-[#E8CBD8]">
            Verifying Tripora Demo Gateway session...
          </p>
        </div>
      ) : loadError || !session ? (
        <div
          data-testid="simulator-error-card"
          className="bento-card-glass p-7 border-rose-400/45 space-y-4 text-center"
        >
          <span className="inline-flex px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/40 text-[10px] font-mono uppercase text-rose-200">
            SESSION UNAVAILABLE OR EXPIRED
          </span>
          <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
            Cannot Open Payment Simulator
          </h2>
          <p className="text-xs sm:text-sm text-[#E8CBD8]/85">
            {loadError || "Invalid or expired demo transaction reference."}
          </p>
          <Link href="/bookings" className="btn-tripora-cta inline-flex !py-2.5 !px-5 !text-xs">
            Return to Tripora Bookings
          </Link>
        </div>
      ) : submittedResult ? (
        <section
          data-testid="simulator-submitted-card"
          className="bento-card-glass p-7 border-[#16B8B0]/50 space-y-5 text-center"
        >
          <span
            className={`inline-flex px-3.5 py-1 rounded-full text-[11px] font-mono uppercase tracking-widest border ${
              submittedResult.simulatorStatus === "SUCCESS"
                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                : submittedResult.simulatorStatus === "PENDING"
                  ? "bg-amber-500/20 border-amber-300/50 text-amber-200"
                  : "bg-rose-500/20 border-rose-400/50 text-rose-200"
            }`}
          >
            SIMULATION SUBMITTED: {submittedResult.simulatorStatus}
          </span>
          <h2 className="font-display font-extrabold text-2xl text-[#FFFDFE]">
            {submittedResult.simulatorStatus === "SUCCESS"
              ? "Demo Payment Completed"
              : submittedResult.simulatorStatus === "PENDING"
                ? "Demo Payment Marked Pending"
                : submittedResult.simulatorStatus === "USER_DROPPED"
                  ? "Payment Cancelled by User"
                  : "Demo Payment Marked Failed"}
          </h2>
          <p className="text-xs sm:text-sm text-[#E8CBD8]/85 leading-relaxed">
            {submittedResult.message} Your original Tripora checkout screen updates automatically.
          </p>

          <div className="p-4 rounded-2xl bg-black/45 border border-white/10 text-left text-xs font-mono space-y-2">
            <div className="flex justify-between gap-2">
              <span className="text-[#E8CBD8]/70">Booking Ref</span>
              <span className="text-[#FFD1E3] font-bold">{submittedResult.bookingReference}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#E8CBD8]/70">Demo Amount</span>
              <span className="text-[#FFFDFE] font-bold">{formatINR(submittedResult.amountInr)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#E8CBD8]/70">Method</span>
              <span className="text-[#7EEAE4]">{submittedResult.paymentMethodLabel}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#E8CBD8]/70">Transaction Ref</span>
              <span className="text-[#FFFDFE] truncate max-w-[190px]">{submittedResult.txnid}</span>
            </div>
            {submittedResult.paymentId && (
              <div className="flex justify-between gap-2">
                <span className="text-[#E8CBD8]/70">Demo Receipt Ref</span>
                <span className="text-emerald-200 truncate max-w-[190px]">
                  {submittedResult.paymentId}
                </span>
              </div>
            )}
          </div>
        </section>
      ) : session.isFinalized ? (
        <section
          data-testid="simulator-already-finalized-card"
          className="bento-card-glass p-7 border-white/20 space-y-4 text-center"
        >
          <span className="inline-flex px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[10px] font-mono uppercase text-[#FFD1E3]">
            ALREADY PROCESSED • {session.failureCode || session.status.toUpperCase()}
          </span>
          <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
            Demo Transaction Already Completed
          </h2>
          <p className="text-xs text-[#E8CBD8]/85">
            Transaction <strong className="font-mono text-[#FFFDFE]">{session.txnid}</strong> has already been finalized. Duplicate submissions are blocked for safety.
          </p>
        </section>
      ) : (
        <form
          onSubmit={handleSubmit}
          data-testid="tripora-simulator-form"
          className="bento-card-glass p-6 sm:p-7 border-[#FF9FC7]/40 space-y-6"
        >
          {/* Payment Method & Amount Header */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FF9FC7]/25 to-[#16B8B0]/25 border border-white/20 flex items-center justify-center text-[#7EEAE4] flex-shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                </svg>
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                  {session.paymentMethodLabel}
                </span>
                <h2 className="font-display font-bold text-base sm:text-lg text-[#FFFDFE] truncate">
                  {session.tripTitle}
                </h2>
                <span className="text-[11px] font-mono text-[#E8CBD8]/75 block truncate">
                  {session.bookingReference} • {session.txnid}
                </span>
              </div>
            </div>

            <div className="text-right flex-shrink-0">
              <span className="font-display font-extrabold text-2xl text-[#FFD1E3] block">
                {formatINR(session.amountInr)}
              </span>
              <span
                data-testid="simulator-timer"
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full border inline-block mt-1 ${
                  remainingSeconds <= 60
                    ? "bg-rose-500/20 border-rose-400/50 text-rose-200"
                    : "bg-[#16B8B0]/15 border-[#16B8B0]/40 text-[#7EEAE4]"
                }`}
              >
                {remainingSeconds > 0
                  ? `Expires ${formatCountdown(remainingSeconds)}`
                  : "Expired"}
              </span>
            </div>
          </div>

          {/* Demo OTP Section */}
          <div className="p-4 rounded-2xl bg-black/45 border border-white/15 space-y-2.5">
            <label
              htmlFor="demo-otp-input"
              className="block text-xs sm:text-sm font-medium text-[#FFFDFE]"
            >
              Please enter the DEMO OTP{" "}
              <strong className="font-mono text-[#7EEAE4] bg-[#16B8B0]/15 px-1.5 py-0.5 rounded">
                666999
              </strong>{" "}
              to continue the transaction.
            </label>
            <input
              id="demo-otp-input"
              data-testid="simulator-otp-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              required
              value={otp}
              onChange={(e) => {
                setOtp(e.target.value.replace(/\D/g, "").slice(0, 6));
                setSubmitError(null);
              }}
              placeholder="Enter OTP 666999"
              className="w-full rounded-xl bg-white/[0.06] border border-white/25 focus:border-[#16B8B0] px-4 py-3 text-base text-[#FFFDFE] font-mono tracking-[0.25em] outline-none"
            />
            <p className="text-[11px] font-mono text-[#E8CBD8]/70">
              Public student demo code only — do NOT enter any real bank or UPI OTP.
            </p>
          </div>

          {/* Simulation Status Radio Options */}
          <div className="space-y-2.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#FF9FC7] block">
              Select Simulation Status
            </span>
            <div className="space-y-2.5" role="radiogroup" aria-label="Simulation Status">
              {STATUS_OPTIONS.map((opt) => {
                const picked = selectedStatus === opt.value;
                return (
                  <label
                    key={opt.value}
                    data-testid={`simulator-status-${opt.value}`}
                    className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                      picked
                        ? `${opt.ring} shadow-lg`
                        : "bg-white/[0.03] border-white/15 text-[#E8CBD8] hover:border-white/30"
                    }`}
                  >
                    <input
                      type="radio"
                      name="simulatorStatus"
                      value={opt.value}
                      checked={picked}
                      onChange={() => {
                        setSelectedStatus(opt.value);
                        setSubmitError(null);
                      }}
                      className="sr-only"
                    />
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                        picked ? "border-white" : "border-white/40"
                      }`}
                    >
                      {picked && <span className={`w-2 h-2 rounded-full ${opt.dot}`} />}
                    </span>
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-xs sm:text-sm block">
                        {opt.label}
                      </span>
                      <span className="text-[11px] opacity-85 block leading-snug mt-0.5">
                        {opt.subtitle}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {submitError && (
            <div
              role="alert"
              data-testid="simulator-submit-error"
              className="p-3 rounded-xl bg-rose-500/20 border border-rose-400/50 text-xs font-mono text-rose-100"
            >
              {submitError}
            </div>
          )}

          <button
            type="submit"
            data-testid="simulator-submit-btn"
            disabled={submitting || remainingSeconds <= 0}
            className="btn-tripora-cta w-full justify-center !py-4 !text-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-4 rounded-full border-2 border-[#321D3F]/40 border-t-[#321D3F] animate-spin" />
                Submitting Simulation...
              </span>
            ) : (
              `Submit (${selectedStatus})`
            )}
          </button>
        </form>
      )}
    </div>
  );
}

export default function DemoSimulatorPage({
  params,
}: {
  params: Promise<{ txnid: string }>;
}) {
  const { txnid } = use(params);
  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip flex flex-col justify-center">
      <div className="fixed top-0 left-1/4 w-[500px] h-[500px] bg-[radial-gradient(circle,rgba(255,159,199,0.12)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 right-1/4 w-[500px] h-[500px] bg-[radial-gradient(circle,rgba(22,184,176,0.10)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <Suspense
        fallback={
          <div className="p-12 text-center text-xs font-mono text-[#E8CBD8]">
            Loading Tripora Payment Simulator...
          </div>
        }
      >
        <SimulatorContent txnid={txnid} />
      </Suspense>
    </main>
  );
}
