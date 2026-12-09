"use client";

import React, { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { fetchAuthorizedBookingClient } from "@/lib/booking-checkout-client";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentStatusLabel,
  isBookingFullyPaid,
  type BookingRecord,
} from "@/lib/booking-types";
import BookingHeader from "../../../components/BookingHeader";

function PaymentFailedContent({ bookingId }: { bookingId: string }) {
  const searchParams = useSearchParams();
  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const paramToken = searchParams.get("token") || "";
  const rawOutcome = searchParams.get("outcome") || "";
  const outcome: "cancelled" | "user_dropped" | "failed" =
    rawOutcome === "user_dropped"
      ? "user_dropped"
      : rawOutcome === "cancelled"
        ? "cancelled"
        : "failed";
  const reason = searchParams.get("reason") || "";
  const orderId = searchParams.get("orderId") || searchParams.get("txnid") || "";
  const isDemoMode = searchParams.get("mode") === "demo";

  useEffect(() => {
    let active = true;
    const loadBooking = async () => {
      let token = paramToken;
      if (!token) {
        try {
          token = sessionStorage.getItem(`tripora_booking_token_${bookingId}`) || "";
        } catch {
          token = "";
        }
      }
      try {
        const result = await fetchAuthorizedBookingClient(bookingId, token);
        if (!active) return;
        if (!result.ok || !result.booking) {
          setErrorMsg(result.error || "Unable to load booking.");
          return;
        }
        setBooking(result.booking);
      } catch {
        if (active) setErrorMsg("Network error loading payment details.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadBooking();
    return () => {
      active = false;
    };
  }, [bookingId, paramToken]);

  const dossierHref = `/bookings/${encodeURIComponent(bookingId)}${
    paramToken ? `?token=${encodeURIComponent(paramToken)}` : ""
  }`;
  const checkoutHref = `/bookings/${encodeURIComponent(bookingId)}/checkout${
    paramToken ? `?token=${encodeURIComponent(paramToken)}` : ""
  }`;

  const canRetry = Boolean(
    booking &&
      booking.booking_status !== "cancelled" &&
      booking.booking_status !== "rejected" &&
      !isBookingFullyPaid(booking.payment_status)
  );

  return (
    <div className="relative z-10 max-w-3xl mx-auto px-6 sm:px-10 py-14 space-y-8">
      {loading ? (
        <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
          Loading booking payment status...
        </div>
      ) : errorMsg || !booking ? (
        <div className="bento-card-glass p-10 text-center space-y-4">
          <p className="text-base text-[#FFD1E3]">{errorMsg || "Booking not found."}</p>
          <Link href="/bookings" className="btn-tripora-cta inline-flex !py-2.5 !px-5 !text-xs">
            Go to My Bookings
          </Link>
        </div>
      ) : (
        <section
          data-testid="payment-failed-card"
          className="bento-card-glass p-7 sm:p-10 border-rose-400/40 space-y-6"
        >
          <div className="space-y-2 text-center">
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-rose-500/20 border border-rose-400/45 text-[11px] font-mono uppercase tracking-widest text-rose-200">
              {isDemoMode || booking.payment_provider === "demo_mode"
                ? outcome === "user_dropped"
                  ? "DEMO MODE • USER_DROPPED (CANCELLED BY USER)"
                  : "DEMO MODE • SIMULATED PAYMENT FAILED"
                : outcome === "cancelled"
                  ? "CASHFREE SANDBOX CHECKOUT CANCELLED"
                  : "CASHFREE SANDBOX TEST PAYMENT FAILED"}
            </span>
            <h1 className="font-display font-extrabold text-3xl text-[#FFFDFE]">
              {outcome === "user_dropped"
                ? "Payment Cancelled by User (USER_DROPPED)"
                : outcome === "cancelled"
                  ? "Payment Was Cancelled Before Completion"
                  : "Your Payment Attempt Was Not Completed"}
            </h1>
            <p className="text-xs sm:text-sm text-[#E8CBD8]/85 max-w-lg mx-auto">
              {reason ||
                booking.payment_failure_reason ||
                "No amount was verified or captured. Your reservation remains saved so you can retry payment anytime while eligible."}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs p-5 rounded-2xl bg-black/40 border border-white/10">
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Booking Reference
              </span>
              <span className="font-mono font-bold text-sm text-[#FFFDFE]">
                {booking.booking_reference}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Remaining Payable (INR)
              </span>
              <span className="font-display font-extrabold text-lg text-[#FFD1E3]">
                {formatINR(
                  (booking.remaining_balance ?? 0) > 0
                    ? booking.remaining_balance ?? 0
                    : booking.total_amount
                )}
              </span>
              {(booking.amount_paid ?? 0) > 0 && (
                <span className="text-[10px] font-mono text-emerald-200/85 block mt-0.5">
                  Already paid: {formatINR(booking.amount_paid ?? 0)} / Total {formatINR(booking.total_amount)}
                </span>
              )}
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Payment Status
              </span>
              <span className="font-mono text-rose-200">
                {formatPaymentStatusLabel(booking.payment_status)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Booking Status
              </span>
              <span className="font-mono text-[#E8CBD8]">
                {formatBookingStatusLabel(booking.booking_status)}
              </span>
            </div>
            {(orderId || booking.gateway_order_id) && (
              <div className="sm:col-span-2">
                <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                  Last Cashfree Order ID
                </span>
                <span className="font-mono text-[#E8CBD8] break-all">
                  {orderId || booking.gateway_order_id}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {canRetry && (
              <Link href={checkoutHref} className="btn-tripora-cta !py-3 !px-6 !text-xs">
                Retry Payment Now →
              </Link>
            )}
            <Link
              href={dossierHref}
              className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
            >
              Return to Booking Details
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

export default function PaymentFailedPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <BookingHeader subtitle="CASHFREE SANDBOX TEST PAYMENT STATUS" activeNav="bookings" />
      <Suspense
        fallback={
          <div className="max-w-3xl mx-auto px-6 py-16 text-center text-xs font-mono text-[#E8CBD8]">
            Loading payment status...
          </div>
        }
      >
        <PaymentFailedContent bookingId={id} />
      </Suspense>
    </main>
  );
}
