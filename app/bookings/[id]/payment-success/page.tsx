"use client";

import React, { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentMethodLabel,
  formatPaymentPlanLabel,
  formatPaymentStatusLabel,
  isBookingFullyPaid,
  isBookingPartiallyPaid,
  type BookingRecord,
} from "@/lib/booking-types";
import BookingHeader from "../../../components/BookingHeader";

function PaymentSuccessContent({ bookingId }: { bookingId: string }) {
  const searchParams = useSearchParams();
  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const paramToken = searchParams.get("token") || "";
  const urlModeParam = searchParams.get("mode") || "";
  const urlMethodParam = searchParams.get("method") || "";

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
      const query = token ? `?token=${encodeURIComponent(token)}` : "";
      try {
        const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}${query}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setErrorMsg(json.error || "Unable to verify payment receipt.");
          return;
        }
        setBooking(json.booking as BookingRecord);
      } catch {
        if (active) setErrorMsg("Network error loading payment confirmation.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadBooking();
    return () => {
      active = false;
    };
  }, [bookingId, paramToken]);

  const tokenForUrl = paramToken;
  const dossierHref = `/bookings/${encodeURIComponent(bookingId)}${
    tokenForUrl ? `?token=${encodeURIComponent(tokenForUrl)}` : ""
  }`;
  const checkoutHref = `/bookings/${encodeURIComponent(bookingId)}/checkout${
    tokenForUrl ? `?token=${encodeURIComponent(tokenForUrl)}` : ""
  }`;
  const latestPayment = booking?.payments?.[0] || null;
  const isDemoReceipt =
    urlModeParam === "demo" ||
    booking?.payment_provider === "demo_mode" ||
    Boolean(latestPayment?.is_demo || latestPayment?.provider === "demo_mode");
  const resolvedMethodLabel =
    urlMethodParam || latestPayment?.payment_method
      ? formatPaymentMethodLabel(urlMethodParam || latestPayment?.payment_method)
      : isDemoReceipt
        ? "Simulated Demo Checkout"
        : "Razorpay Test Checkout";

  return (
    <div className="relative z-10 max-w-3xl mx-auto px-6 sm:px-10 py-14 space-y-8">
      {loading ? (
        <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
          Verifying payment receipt...
        </div>
      ) : errorMsg || !booking ? (
        <div className="bento-card-glass p-10 text-center space-y-4">
          <p className="text-base text-[#FFD1E3]">{errorMsg || "Booking not found."}</p>
          <Link href="/bookings" className="btn-tripora-cta inline-flex !py-2.5 !px-5 !text-xs">
            Go to My Bookings
          </Link>
        </div>
      ) : !isBookingFullyPaid(booking.payment_status) &&
        !isBookingPartiallyPaid(booking.payment_status) ? (
        <div className="bento-card-glass p-10 text-center space-y-4">
          <span className="text-[11px] font-mono uppercase tracking-widest text-amber-200 block">
            PAYMENT NOT VERIFIED YET
          </span>
          <h1 className="font-display font-bold text-2xl text-[#FFFDFE]">
            Current Payment Status: {formatPaymentStatusLabel(booking.payment_status)}
          </h1>
          <p className="text-xs text-[#E8CBD8]/80">
            This reservation does not have a verified Razorpay test payment yet.
          </p>
          <Link href={dossierHref} className="btn-tripora-cta inline-flex !py-2.5 !px-6 !text-xs">
            Return to Booking &amp; Complete Payment →
          </Link>
        </div>
      ) : (
        <section
          data-testid="payment-success-card"
          className={`bento-card-glass p-7 sm:p-10 space-y-6 ${
            isBookingPartiallyPaid(booking.payment_status)
              ? "border-amber-400/40"
              : "border-emerald-400/40"
          }`}
        >
          <div className="space-y-2 text-center">
            <span
              className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full border text-[11px] font-mono uppercase tracking-widest ${
                isDemoReceipt
                  ? "bg-[#16B8B0]/20 border-[#16B8B0]/50 text-[#7EEAE4]"
                  : isBookingPartiallyPaid(booking.payment_status)
                    ? "bg-amber-500/20 border-amber-400/45 text-amber-200"
                    : "bg-emerald-500/20 border-emerald-400/45 text-emerald-200"
              }`}
            >
              ✓{" "}
              {isDemoReceipt
                ? "DEMO MODE RECEIPT — NO REAL MONEY TRANSFERRED"
                : isBookingPartiallyPaid(booking.payment_status)
                  ? "ADVANCE DEPOSIT VERIFIED (RAZORPAY TEST)"
                  : "RAZORPAY TEST PAYMENT VERIFIED"}
            </span>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE]">
              {isDemoReceipt
                ? isBookingPartiallyPaid(booking.payment_status)
                  ? "Booking Confirmed • Demo Advance Recorded"
                  : "Booking Confirmed • Demo Receipt Generated"
                : isBookingPartiallyPaid(booking.payment_status)
                  ? "Booking Confirmed • Advance Payment Received"
                  : "Booking Confirmed • Payment Successful"}
            </h1>
            <p className="text-xs sm:text-sm text-[#E8CBD8]/85 max-w-lg mx-auto">
              {isDemoReceipt
                ? `Simulated payment recorded via ${resolvedMethodLabel} in Demo Mode (no actual funds were transferred).${
                    isBookingPartiallyPaid(booking.payment_status)
                      ? ` Remaining demo balance: ${formatINR(booking.remaining_balance ?? 0)}.`
                      : ""
                  }`
                : isBookingPartiallyPaid(booking.payment_status)
                  ? `Your test-mode Razorpay advance deposit signature was verified on the server. Your remaining balance of ${formatINR(booking.remaining_balance ?? 0)} can be paid anytime from your booking page.`
                  : "Your test-mode Razorpay signature was verified on the server and linked to your Tripora reservation."}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs p-5 rounded-2xl bg-black/40 border border-white/10">
            <div className="sm:col-span-2 pb-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                  Package / Trip Confirmed
                </span>
                <span className="font-display font-bold text-base text-[#FFFDFE]">
                  {booking.trip_title}
                </span>
              </div>
              <div className="text-left sm:text-right">
                <span className="text-[10px] font-mono uppercase text-[#7EEAE4] block">
                  Destination &amp; Dates
                </span>
                <span className="font-mono text-[#E8CBD8]">
                  {booking.destination_name} • {booking.departure_date}
                  {booking.return_date ? ` → ${booking.return_date}` : ""} •{" "}
                  {booking.traveller_count}{" "}
                  {booking.traveller_count === 1 ? "Guest" : "Guests"}
                </span>
              </div>
            </div>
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
                Payment Plan
              </span>
              <span className="font-mono font-bold text-sm text-[#FFD1E3]">
                {formatPaymentPlanLabel(booking.payment_plan, booking.advance_percent)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Total Booking Amount
              </span>
              <span className="font-mono font-bold text-base text-[#FFFDFE]">
                {formatINR(booking.total_amount)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Amount Paid (INR)
              </span>
              <span className="font-display font-extrabold text-lg text-emerald-200">
                {formatINR(booking.amount_paid ?? 0)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Remaining Balance
              </span>
              <span
                className={`font-display font-extrabold text-lg ${
                  (booking.remaining_balance ?? 0) > 0 ? "text-amber-200" : "text-emerald-200"
                }`}
              >
                {formatINR(booking.remaining_balance ?? 0)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Payment Status
              </span>
              <span className="font-mono font-semibold text-[#FFD1E3]">
                {formatPaymentStatusLabel(booking.payment_status)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                {isDemoReceipt ? "Demo Method / Mode" : "Razorpay Order ID"}
              </span>
              <span className="font-mono text-[#E8CBD8] break-all">
                {isDemoReceipt
                  ? `${resolvedMethodLabel} (${booking.razorpay_order_id || searchParams.get("orderId") || "DEMO"})`
                  : booking.razorpay_order_id || searchParams.get("orderId") || "—"}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                {isDemoReceipt ? "Simulated Reference ID" : "Razorpay Payment ID"}
              </span>
              <span className="font-mono text-[#E8CBD8] break-all">
                {booking.razorpay_payment_id || searchParams.get("paymentId") || "—"}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Verified Timestamp
              </span>
              <span className="font-mono text-[#FFFDFE]">
                {booking.paid_at ? new Date(booking.paid_at).toLocaleString() : "Verified"}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Booking Status
              </span>
              <span className="font-mono text-[#FFD1E3]">
                {formatBookingStatusLabel(booking.booking_status)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {(booking.remaining_balance ?? 0) > 0 ? (
              <Link
                href={checkoutHref}
                data-testid="pay-remaining-balance-link"
                className="btn-tripora-cta !py-3 !px-6 !text-xs"
              >
                Pay Remaining Balance ({formatINR(booking.remaining_balance ?? 0)}) →
              </Link>
            ) : (
              <Link href={dossierHref} className="btn-tripora-cta !py-3 !px-6 !text-xs">
                View Booking Dossier →
              </Link>
            )}
            <Link
              href="/bookings"
              className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
            >
              My Bookings
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

export default function PaymentSuccessPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <BookingHeader subtitle="BOOKING PAYMENT RECEIPT" activeNav="bookings" />
      <Suspense
        fallback={
          <div className="max-w-3xl mx-auto px-6 py-16 text-center text-xs font-mono text-[#E8CBD8]">
            Loading payment receipt...
          </div>
        }
      >
        <PaymentSuccessContent bookingId={id} />
      </Suspense>
    </main>
  );
}
