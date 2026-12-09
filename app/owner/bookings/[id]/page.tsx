"use client";

import React, { use, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentMethodLabel,
  formatPaymentPlanLabel,
  formatPaymentStatusLabel,
  isBookingFullyPaid,
  isBookingPartiallyPaid,
  type OwnerBookingRecord,
} from "@/lib/booking-types";
import ItineraryDayCard from "../../../components/ItineraryDayCard";
import OwnerPortalShell from "../../../components/OwnerPortalShell";

type PendingDialogAction = "confirm" | "reject" | "cancel" | null;

function OwnerBookingDetailContent({
  bookingId,
  onUnauthorized,
}: {
  bookingId: string;
  onUnauthorized: () => void;
}) {
  const [booking, setBooking] = useState<OwnerBookingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [internalNotes, setInternalNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const [dialogAction, setDialogAction] = useState<PendingDialogAction>(null);
  const [actionReason, setActionReason] = useState("");
  const [performingAction, setPerformingAction] = useState(false);

  useEffect(() => {
    let active = true;
    const loadDetail = async () => {
      try {
        const res = await fetch(`/api/owner/bookings/${encodeURIComponent(bookingId)}`, {
          cache: "no-store",
        });
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load booking.");
        if (active) {
          const b = json.booking as OwnerBookingRecord;
          setBooking(b);
          setInternalNotes(b.internal_notes || "");
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to fetch booking.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadDetail();
    return () => {
      active = false;
    };
  }, [bookingId, onUnauthorized]);

  const handleSaveNotes = async () => {
    if (!booking) return;
    setSavingNotes(true);
    setStatusFeedback(null);
    setError(null);
    try {
      const res = await fetch(`/api/owner/bookings/${encodeURIComponent(booking.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_notes", internalNotes }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not save internal notes.");
        return;
      }
      setBooking(json.booking as OwnerBookingRecord);
      setStatusFeedback("Internal notes saved & recorded in booking history.");
    } catch {
      setError("Network error saving internal notes.");
    } finally {
      setSavingNotes(false);
    }
  };

  const handleConfirmDialogSubmit = async () => {
    if (!booking || !dialogAction) return;
    setPerformingAction(true);
    setStatusFeedback(null);
    setError(null);

    try {
      const res = await fetch(`/api/owner/bookings/${encodeURIComponent(booking.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: dialogAction, reason: actionReason }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Action could not be completed.");
        setDialogAction(null);
        return;
      }
      setBooking(json.booking as OwnerBookingRecord);
      setStatusFeedback(
        dialogAction === "confirm"
          ? "Booking confirmed."
          : dialogAction === "reject"
            ? "Pending booking rejected and slots released."
            : "Booking cancelled under policy and slots released."
      );
      setActionReason("");
      setDialogAction(null);
    } catch {
      setError("Network error executing booking action.");
    } finally {
      setPerformingAction(false);
    }
  };

  if (loading) {
    return (
      <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
        Loading booking dossier &amp; itinerary...
      </div>
    );
  }

  if (error && !booking) {
    return (
      <div className="bento-card-glass p-8 text-center space-y-4">
        <p className="text-base text-[#FFD1E3]">{error}</p>
        <Link href="/owner/bookings" className="btn-tripora-cta inline-flex !py-2.5 !px-5 !text-xs">
          ← Back to All Bookings
        </Link>
      </div>
    );
  }

  if (!booking) return null;

  const canConfirmOrReject =
    booking.booking_status === "pending" || booking.booking_status === "awaiting_confirmation";
  const canCancel =
    booking.booking_status !== "cancelled" && booking.booking_status !== "rejected";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/owner/bookings"
          className="text-xs font-mono uppercase tracking-wider text-[#E8CBD8] hover:text-[#FF9FC7]"
        >
          ← Back to All Bookings
        </Link>
        <span className="text-xs font-mono text-[#FFD1E3]">
          Ref: {booking.booking_reference}
        </span>
      </div>

      {statusFeedback && (
        <div className="p-4 rounded-2xl bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-xs font-mono text-[#FFD1E3]">
          {statusFeedback}
        </div>
      )}
      {error && (
        <div className="p-4 rounded-2xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3]">
          {error}
        </div>
      )}

      {/* Top Header + Quick Action Buttons */}
      <section className="bento-card-glass p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-[#FF9FC7]/20 border border-[#FF9FC7]/45 text-xs font-mono text-[#FFD1E3]" data-testid="owner-detail-booking-status">
              {formatBookingStatusLabel(booking.booking_status)}
            </span>
            <span className="px-3 py-1 rounded-full bg-white/[0.06] border border-white/15 text-xs font-mono text-[#E8CBD8]">
              {formatPaymentStatusLabel(booking.payment_status)}
            </span>
            <span className="px-3 py-1 rounded-full bg-white/[0.04] border border-white/10 text-xs font-mono text-[#FF9FC7]">
              {booking.booking_type === "fixed_package" ? "Fixed Package" : "Custom Trip"}
            </span>
          </div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFFDFE]">
            {booking.trip_title}
          </h1>
          <p className="text-xs font-mono text-[#E8CBD8]/80">
            Booking Reference: <strong className="text-[#FFFDFE]">{booking.booking_reference}</strong> • Created{" "}
            {new Date(booking.created_at).toLocaleString()}
          </p>
        </div>

        {/* Owner Action Triggers */}
        <div className="flex flex-wrap items-center gap-3">
          {canConfirmOrReject && (
            <>
              <button
                type="button"
                onClick={() => {
                  setActionReason("");
                  setDialogAction("confirm");
                }}
                id="btn-owner-confirm"
                className="btn-tripora-cta !py-2.5 !px-5 !text-xs"
              >
                ✓ Confirm Booking
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionReason("");
                  setDialogAction("reject");
                }}
                id="btn-owner-reject"
                className="px-4 py-2.5 rounded-full bg-[#FF6FAE]/20 hover:bg-[#FF6FAE]/35 border border-[#FF6FAE]/50 text-xs font-mono uppercase tracking-wider text-[#FFD1E3]"
              >
                ✕ Reject Pending
              </button>
            </>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={() => {
                setActionReason("");
                setDialogAction("cancel");
              }}
              id="btn-owner-cancel"
              className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-xs font-mono uppercase tracking-wider text-[#E8CBD8]"
            >
              Cancel Booking (Policy)
            </button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT 8 COLS: Customer Info, Trip Info, Itinerary & History */}
        <div className="lg:col-span-8 space-y-6">
          {/* Customer Information */}
          <section className="bento-card-glass p-6 space-y-4">
            <h2 className="font-display font-bold text-xl text-[#FFFDFE] pb-3 border-b border-white/10">
              Customer Information
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
                <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                  Customer Name
                </span>
                <span className="text-sm font-semibold text-[#FFFDFE]">
                  {booking.primary_contact.fullName}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
                <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                  Email Address
                </span>
                <span className="text-sm text-[#FFFDFE] break-all">
                  {booking.primary_contact.email}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
                <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                  Contact Number
                </span>
                <span className="text-sm font-mono text-[#FFFDFE]">
                  {booking.primary_contact.phone}
                </span>
              </div>
            </div>

            {booking.additional_travellers.length > 0 && (
              <div className="pt-2">
                <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/75 block mb-2">
                  Additional Travellers ({booking.additional_travellers.length})
                </span>
                <div className="flex flex-wrap gap-2">
                  {booking.additional_travellers.map((t, i) => (
                    <span
                      key={i}
                      className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/15 text-xs text-[#FFFDFE]"
                    >
                      {t.fullName}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {booking.booking_notes && (
              <div className="pt-2 text-xs">
                <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/75 block mb-1">
                  Customer Booking Notes
                </span>
                <p className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-[#E8CBD8]">
                  {booking.booking_notes}
                </p>
              </div>
            )}
          </section>

          {/* Trip Information & Day-Wise Itinerary */}
          <section className="bento-card-glass p-6 space-y-5">
            <h2 className="font-display font-bold text-xl text-[#FFFDFE] pb-3 border-b border-white/10">
              Trip Information &amp; Day-Wise Itinerary
            </h2>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="relative w-20 h-20 rounded-2xl overflow-hidden border border-white/15 flex-shrink-0">
                <Image
                  src={booking.destination_image}
                  alt={booking.destination_name}
                  fill
                  sizes="88px"
                  className="object-cover"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1 text-xs">
                <div>
                  <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                    Destination
                  </span>
                  <span className="font-semibold text-[#FFFDFE]">{booking.destination_name}</span>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                    Travel Dates
                  </span>
                  <span className="font-mono text-[#FFFDFE]">
                    {booking.departure_date}
                    {booking.return_date ? ` → ${booking.return_date}` : ""}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                    Travellers
                  </span>
                  <span className="font-mono text-[#FFFDFE]">{booking.traveller_count} Guests</span>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                    Source Reference
                  </span>
                  <span className="font-mono text-[#E8CBD8]">
                    {booking.package_slug || booking.quotation_id?.slice(0, 8) || "Custom"}
                  </span>
                </div>
              </div>
            </div>

            {booking.itinerary.length > 0 ? (
              <div className="space-y-3 pt-2">
                {booking.itinerary.map((day) => (
                  <ItineraryDayCard
                    key={day.day}
                    destinationId={booking.destination_id}
                    destinationName={booking.destination_name}
                    day={day}
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs font-mono text-[#E8CBD8]/70">
                No structured day-wise itinerary items attached to this reservation.
              </p>
            )}
          </section>

          {/* Booking Audit History */}
          <section className="bento-card-glass p-6 space-y-4">
            <h2 className="font-display font-bold text-xl text-[#FFFDFE] pb-3 border-b border-white/10">
              Booking History ({booking.history.length})
            </h2>
            <div className="space-y-3" data-testid="booking-history-list">
              {booking.history.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#FF9FC7]/15 text-[#FFD1E3]">
                        {ev.actor_type}
                      </span>
                      <span className="font-mono uppercase text-[10px] text-[#FF9FC7]">
                        {ev.event_type.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="text-[#FFFDFE] mt-1">{ev.summary}</p>
                  </div>
                  <span className="text-[10px] font-mono text-[#E8CBD8]/70 whitespace-nowrap">
                    {new Date(ev.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* RIGHT 4 COLS: Booking Meta, Price Breakdown & Internal Notes */}
        <div className="lg:col-span-4 space-y-6">
          <section className="bento-card-glass p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#FFFDFE] pb-3 border-b border-white/10">
              Booking Information
            </h2>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="font-mono text-[#E8CBD8]/75">Reference</span>
                <span className="font-mono text-[#FFFDFE]">{booking.booking_reference}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-mono text-[#E8CBD8]/75">Created</span>
                <span className="font-mono text-[#FFFDFE]">
                  {new Date(booking.created_at).toLocaleDateString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-mono text-[#E8CBD8]/75">Type</span>
                <span className="font-mono text-[#FFD1E3]">
                  {booking.booking_type === "fixed_package" ? "Fixed Package" : "Custom Trip"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-mono text-[#E8CBD8]/75">Booking Status</span>
                <span className="font-mono text-[#FF9FC7]">
                  {formatBookingStatusLabel(booking.booking_status)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-mono text-[#E8CBD8]/75">Payment Status</span>
                <span className="font-mono text-[#FFFDFE]">
                  {formatPaymentStatusLabel(booking.payment_status)}
                </span>
              </div>
            </div>
            {(booking.rejection_reason || booking.cancellation_reason) && (
              <div className="p-3 rounded-xl bg-[#FF6FAE]/15 border border-[#FF6FAE]/40 text-xs text-[#FFD1E3]">
                <strong>Reason:</strong>{" "}
                {booking.rejection_reason || booking.cancellation_reason}
              </div>
            )}
          </section>

          {/* Price Information */}
          <section className="bento-card-glass p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#FFFDFE] pb-3 border-b border-white/10">
              Price Information (INR ₹)
            </h2>
            <div className="space-y-2 text-xs">
              {booking.price_snapshot.perPersonPrice !== null ? (
                <div className="flex justify-between">
                  <span className="text-[#E8CBD8]">
                    {formatINR(booking.price_snapshot.perPersonPrice)} ×{" "}
                    {booking.traveller_count} guests
                  </span>
                  <span className="font-mono text-[#FFFDFE]">
                    {formatINR(booking.price_snapshot.baseSubtotal)}
                  </span>
                </div>
              ) : (
                booking.price_snapshot.costBreakdown?.map((item, idx) => (
                  <div key={idx} className="flex justify-between text-[11px]">
                    <span className="text-[#E8CBD8]/90">{item.label}</span>
                    <span className="font-mono text-[#FFFDFE]">
                      {formatINR(item.amount)}
                    </span>
                  </div>
                ))
              )}

              {booking.selected_addons.map((addon) => (
                <div key={addon.id} className="flex justify-between text-[#FFD1E3]">
                  <span>+ {addon.name}</span>
                  <span className="font-mono">{formatINR(addon.totalPrice)}</span>
                </div>
              ))}

              {booking.price_snapshot.discountAmount > 0 && (
                <div className="flex justify-between text-[#FF9FC7]">
                  <span>{booking.price_snapshot.discountReason || "Discount"}</span>
                  <span className="font-mono">
                    −{formatINR(booking.price_snapshot.discountAmount)}
                  </span>
                </div>
              )}

              <div className="flex justify-between">
                <span className="text-[#E8CBD8]/80">
                  Taxes &amp; Fees ({booking.price_snapshot.taxRatePercent}% GST)
                </span>
                <span className="font-mono text-[#FFFDFE]">
                  {formatINR(booking.price_snapshot.taxAmount)}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-white/15 flex items-baseline justify-between">
              <span className="text-xs font-mono uppercase text-[#E8CBD8]">
                Final Agreed Amount
              </span>
              <span className="font-display font-extrabold text-2xl text-[#FFD1E3]">
                {formatINR(booking.total_amount)}
              </span>
            </div>
          </section>

          {/* Read-Only Cashfree Sandbox & Historical Payment Ledger */}
          <section
            data-testid="owner-payment-details-card"
            className="bento-card-glass p-6 space-y-4"
          >
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                SERVER-VERIFIED GATEWAY LEDGER
              </span>
              <h2 className="font-display font-bold text-lg text-[#FFFDFE] mt-0.5">
                Payment &amp; Gateway Details
              </h2>
            </div>

            {booking.payment_provider === "demo_mode" && (
              <div className="p-3 rounded-xl bg-[#16B8B0]/15 border border-[#16B8B0]/40 text-[11px] font-mono text-[#7EEAE4]">
                DEMO TRANSACTION — Simulated student demo payment (excluded from real revenue totals).
              </div>
            )}

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="font-mono text-[#E8CBD8]/75">Booking Ref</span>
                <span className="font-mono text-[#FFFDFE]">{booking.booking_reference}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="font-mono text-[#E8CBD8]/75">Total Booking Value</span>
                <span className="font-mono font-semibold text-[#FFFDFE]">
                  {formatINR(booking.total_amount)} (INR)
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="font-mono text-[#E8CBD8]/75">Payment Plan</span>
                <span className="font-mono text-[#FFD1E3]">
                  {formatPaymentPlanLabel(booking.payment_plan, booking.advance_percent)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="font-mono text-[#E8CBD8]/75">Amount Received</span>
                <span className="font-mono font-semibold text-emerald-300">
                  {formatINR(booking.amount_paid ?? 0)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="font-mono text-[#E8CBD8]/75">Outstanding Balance</span>
                <span
                  className={`font-mono font-semibold ${
                    (booking.remaining_balance ?? 0) > 0 ? "text-amber-200" : "text-emerald-200"
                  }`}
                >
                  {formatINR(booking.remaining_balance ?? 0)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="font-mono text-[#E8CBD8]/75">Payment Status</span>
                <span
                  className={`font-mono font-semibold ${
                    isBookingFullyPaid(booking.payment_status)
                      ? "text-emerald-300"
                      : isBookingPartiallyPaid(booking.payment_status)
                        ? "text-amber-300"
                        : booking.payment_status === "failed"
                          ? "text-rose-300"
                          : "text-[#FFD1E3]"
                  }`}
                >
                  {formatPaymentStatusLabel(booking.payment_status)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="font-mono text-[#E8CBD8]/75">Gateway Mode</span>
                <span className="font-mono text-[#FFFDFE]">
                  {booking.payment_provider === "demo_mode"
                    ? "Demo Mode (Simulated — No Funds)"
                    : booking.payment_provider === "cashfree_sandbox"
                      ? "Cashfree Sandbox (TEST MODE)"
                      : booking.payment_provider === "razorpay_test" ||
                          booking.payment_provider === "payu_sandbox"
                        ? "Historical Test Gateway Record"
                        : booking.payment_provider || "Not Initiated"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="font-mono text-[#E8CBD8]/75">Payment Date</span>
                <span className="font-mono text-[#FFFDFE]">
                  {booking.paid_at ? new Date(booking.paid_at).toLocaleString() : "—"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="font-mono text-[#E8CBD8]/75">Gateway Verification</span>
                <span className="font-mono text-[#FFFDFE]">
                  {booking.payment_verified ? "Verified (Cashfree Server API / Legacy)" : "Unverified"}
                </span>
              </div>
              <div className="pt-2 border-t border-white/10 space-y-1">
                <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block">
                  Gateway Order ID (Cashfree order_id)
                </span>
                <span className="font-mono text-[11px] text-[#FFFDFE] break-all block">
                  {booking.gateway_order_id || "—"}
                </span>
              </div>
              <div className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block">
                  Gateway Payment ID (cf_payment_id)
                </span>
                <span className="font-mono text-[11px] text-[#FFD1E3] break-all block">
                  {booking.gateway_payment_id || "—"}
                </span>
              </div>
              {booking.payment_failure_reason && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-[11px] text-rose-100">
                  {booking.payment_failure_reason}
                </div>
              )}
            </div>

            {booking.payments && booking.payments.length > 0 && (
              <div className="pt-3 border-t border-white/10 space-y-2">
                <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                  Transaction Attempts ({booking.payments.length})
                </span>
                <div className="space-y-2 text-[11px] font-mono">
                  {booking.payments.map((p) => (
                    <div
                      key={p.id}
                      className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-0.5"
                    >
                      <div className="flex justify-between gap-2">
                        <span className="text-[#FFFDFE]">
                          {p.is_demo || p.provider === "demo_mode" ? "[DEMO] " : ""}
                          {p.failure_code === "USER_DROPPED"
                            ? "USER_DROPPED"
                            : p.status.toUpperCase()}{" "}
                          •{" "}
                          {p.payment_method
                            ? `${formatPaymentMethodLabel(p.payment_method)} • `
                            : ""}
                          {formatPaymentPlanLabel(p.payment_plan, booking.advance_percent)}
                        </span>
                        <span className="text-[#FFD1E3]">
                          {formatINR(p.amount_inr)} • {new Date(p.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <span className="text-[#E8CBD8]/75 block truncate">
                        Order: {p.order_id}
                      </span>
                      {p.payment_id && (
                        <span className="text-emerald-200/85 block truncate">
                          Pay ID: {p.payment_id}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Private Internal Owner Notes */}
          <section className="bento-card-glass p-6 space-y-3">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                OWNER-ONLY • HIDDEN FROM CUSTOMER
              </span>
              <h2 className="font-display font-bold text-lg text-[#FFFDFE] mt-0.5">
                Internal Booking Notes
              </h2>
            </div>
            <textarea
              rows={4}
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              placeholder="Record supplier confirmations, guide assignment, VIP requests, or cancellation follow-up notes..."
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-3.5 py-3 text-xs text-[#FFFDFE] placeholder-zinc-500 focus:outline-none focus:border-[#FF9FC7]"
              id="textarea-internal-notes"
            />
            <button
              type="button"
              disabled={savingNotes}
              onClick={() => void handleSaveNotes()}
              id="btn-save-internal-notes"
              className="w-full py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-[#FF9FC7]/40 text-xs font-mono uppercase tracking-wider text-[#FFD1E3]"
            >
              {savingNotes ? "Saving Notes..." : "Save Internal Notes"}
            </button>
          </section>
        </div>
      </div>

      {/* Confirmation Dialog Modal for Important Owner Actions */}
      {dialogAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#23121e]/95 border border-[#FFD1E3]/35 p-6 sm:p-7 space-y-5 shadow-[0_25px_70px_rgba(0,0,0,0.9)]">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                CONFIRM OWNER ACTION
              </span>
              <h3 className="font-display font-bold text-xl text-[#FFFDFE] mt-1">
                {dialogAction === "confirm"
                  ? "Confirm Customer Booking?"
                  : dialogAction === "reject"
                    ? "Reject Pending Booking?"
                    : "Cancel Reservation Under Policy?"}
              </h3>
              <p className="text-xs text-[#E8CBD8]/80 mt-2 leading-relaxed">
                {dialogAction === "confirm"
                  ? `This will mark ${booking.booking_reference} as Confirmed.`
                  : dialogAction === "reject"
                    ? `This will mark ${booking.booking_reference} as Rejected and release any reserved package departure slots.`
                    : `This will cancel ${booking.booking_reference} according to cancellation policy and restore any reserved package slots.`}
              </p>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1.5">
                {dialogAction === "confirm" ? "Optional Confirmation Note" : "Reason (Recommended)"}
              </label>
              <input
                type="text"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder={
                  dialogAction === "confirm"
                    ? "e.g. Verified hotel & transport allocation"
                    : "e.g. Customer requested date change / inventory unavailable"
                }
                className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE]"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={performingAction}
                onClick={() => setDialogAction(null)}
                className="px-4 py-2 rounded-full bg-white/[0.06] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={performingAction}
                onClick={() => void handleConfirmDialogSubmit()}
                id="btn-dialog-proceed"
                className="btn-tripora-cta !py-2 !px-5 !text-xs"
              >
                {performingAction ? "Processing..." : "Proceed"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OwnerBookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <OwnerPortalShell title="BOOKING DETAILS" activeNav="bookings">
      {({ onUnauthorized }) => (
        <OwnerBookingDetailContent bookingId={id} onUnauthorized={onUnauthorized} />
      )}
    </OwnerPortalShell>
  );
}
