"use client";

import React, { useState } from "react";
import Link from "next/link";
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
  type PaymentPlan,
} from "@/lib/booking-types";

interface CashfreePaymentPanelProps {
  booking: BookingRecord;
  accessToken?: string | null;
  initialPaymentPlan?: PaymentPlan;
  onBookingUpdated?: (booking: BookingRecord) => void;
  showDossierLink?: boolean;
}

export default function CashfreePaymentPanel({
  booking,
  accessToken,
  initialPaymentPlan,
  showDossierLink = false,
}: CashfreePaymentPanelProps) {
  const [selectedPlan, setSelectedPlan] = useState<PaymentPlan>(
    initialPaymentPlan || booking.payment_plan || "full"
  );

  const token = accessToken || "";
  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";

  const totalAmount = Math.round(Number(booking.total_amount) || 0);
  const amountPaid = Math.max(0, Math.round(Number(booking.amount_paid) || 0));
  const advancePercent = getAdvancePaymentPercent(booking.advance_percent);
  const fullyPaid = isBookingFullyPaid(booking.payment_status);
  const partiallyPaid =
    isBookingPartiallyPaid(booking.payment_status) ||
    (amountPaid > 0 && amountPaid < totalAmount);

  const planBreakdown = calculatePaymentAmounts({
    totalAmount,
    amountPaid,
    requestedPlan: partiallyPaid ? "remaining_balance" : selectedPlan,
    advancePercent,
  });

  const canInitiatePayment =
    booking.booking_status !== "cancelled" &&
    booking.booking_status !== "rejected" &&
    !fullyPaid &&
    booking.payment_status !== "refunded" &&
    planBreakdown.amountPayableNow > 0;

  const buttonLabel = (() => {
    if (partiallyPaid) {
      return `Pay Remaining Balance ${formatINR(planBreakdown.amountPayableNow)} →`;
    }
    if (booking.payment_status === "failed" || booking.payment_status === "pending") {
      return `Retry Pay Now ${formatINR(planBreakdown.amountPayableNow)} →`;
    }
    return `Pay Now ${formatINR(planBreakdown.amountPayableNow)} →`;
  })();

  const isDemoMode = booking.payment_provider === "demo_mode";

  return (
    <section
      id="payment-section"
      data-testid="cashfree-payment-section"
      className="bento-card-glass p-6 sm:p-8 border-[#FF9FC7]/45 bg-[#140D17]/90 space-y-6"
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div>
          <span
            className={`text-[10px] font-mono uppercase tracking-widest block ${
              fullyPaid
                ? "text-emerald-300"
                : partiallyPaid
                  ? "text-amber-300"
                  : booking.payment_status === "failed"
                    ? "text-rose-300"
                    : "text-[#FF9FC7]"
            }`}
          >
            {fullyPaid
              ? isDemoMode
                ? "✓ PAID IN FULL (DEMO MODE)"
                : "✓ PAID IN FULL (CASHFREE SANDBOX TEST MODE)"
              : partiallyPaid
                ? `✓ ${advancePercent}% ADVANCE PAID • BALANCE DUE`
                : booking.booking_status === "cancelled" || booking.booking_status === "rejected"
                  ? "PAYMENT INELIGIBLE — BOOKING CLOSED"
                  : "STEP 2 • CASHFREE SANDBOX (TEST MODE) PAYMENT"}
          </span>
          <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFFDFE] mt-1">
            {fullyPaid
              ? "Booking Payment Completed"
              : partiallyPaid
                ? "Complete Remaining Balance Payment"
                : "Review & Complete Payment"}
          </h2>
        </div>

        <span
          className={`px-3 py-1 rounded-full text-xs font-mono border self-start sm:self-auto ${
            fullyPaid
              ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
              : partiallyPaid
                ? "bg-amber-400/15 border-amber-300/45 text-amber-200"
                : booking.payment_status === "failed"
                  ? "bg-rose-500/15 border-rose-400/40 text-rose-200"
                  : "bg-[#FF9FC7]/15 border-[#FF9FC7]/40 text-[#FFD1E3]"
          }`}
          data-testid="payment-panel-status"
        >
          {formatPaymentStatusLabel(booking.payment_status)}
        </span>
      </div>

      {/* Payment Option Selector (Full vs 20% Advance) when unpaid & eligible */}
      {canInitiatePayment && !partiallyPaid && (
        <div className="space-y-2.5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7] block">
            Select Payment Option (Cashfree Sandbox • TEST MODE)
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              data-testid="payment-option-full"
              onClick={() => setSelectedPlan("full")}
              className={`p-4 rounded-2xl border text-left transition-all ${
                selectedPlan === "full"
                  ? "bg-[#FF9FC7]/15 border-[#FF9FC7] shadow-[0_0_25px_rgba(255,111,174,0.18)]"
                  : "bg-white/[0.03] border-white/15 hover:bg-white/[0.06]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-sm text-[#FFFDFE]">
                  Option 1: Full Payment
                </span>
                <span className="font-mono font-bold text-base text-[#FFD1E3]">
                  {formatINR(totalAmount)}
                </span>
              </div>
              <p className="text-xs text-[#E8CBD8]/75 mt-1">
                Pay 100% of confirmed booking amount now • Remaining balance ₹0.
              </p>
            </button>

            <button
              type="button"
              data-testid="payment-option-advance"
              onClick={() => setSelectedPlan("advance")}
              className={`p-4 rounded-2xl border text-left transition-all ${
                selectedPlan === "advance"
                  ? "bg-[#FF9FC7]/15 border-[#FF9FC7] shadow-[0_0_25px_rgba(255,111,174,0.18)]"
                  : "bg-white/[0.03] border-white/15 hover:bg-white/[0.06]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-sm text-[#FFFDFE]">
                  Option 2: Advance ({advancePercent}%)
                </span>
                <span className="font-mono font-bold text-base text-[#FFD1E3]">
                  {formatINR(planBreakdown.advanceAmount)}
                </span>
              </div>
              <p className="text-xs text-[#E8CBD8]/75 mt-1">
                Pay {formatINR(planBreakdown.advanceAmount)} deposit now •{" "}
                <strong className="text-[#FFFDFE]">
                  {formatINR(totalAmount - planBreakdown.advanceAmount)}
                </strong>{" "}
                remaining balance payable later.
              </p>
            </button>
          </div>
        </div>
      )}

      {/* Required Booking + Payment Plan Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        <div className="md:col-span-6 space-y-2.5 text-xs p-4 rounded-2xl bg-white/[0.03] border border-white/10">
          <div className="flex justify-between gap-3">
            <span className="font-mono text-[#E8CBD8]/70">Booking Reference</span>
            <span className="font-mono font-bold text-[#FFD1E3]" data-testid="payment-booking-ref">
              {booking.booking_reference}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="font-mono text-[#E8CBD8]/70">Destination / Package</span>
            <span className="font-semibold text-[#FFFDFE] text-right">
              {booking.destination_name} — {booking.trip_title}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="font-mono text-[#E8CBD8]/70">Travel Dates</span>
            <span className="font-mono text-[#FFFDFE]">
              {booking.departure_date}
              {booking.return_date ? ` → ${booking.return_date}` : ""}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="font-mono text-[#E8CBD8]/70">Travellers</span>
            <span className="font-mono text-[#FFFDFE]">
              {booking.traveller_count} {booking.traveller_count === 1 ? "Guest" : "Guests"}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="font-mono text-[#E8CBD8]/70">Payment Plan</span>
            <span className="font-mono text-[#FFD1E3]">
              {formatPaymentPlanLabel(
                partiallyPaid ? "advance" : selectedPlan,
                advancePercent
              )}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="font-mono text-[#E8CBD8]/70">Booking Status</span>
            <span className="font-mono text-[#FF9FC7]">
              {formatBookingStatusLabel(booking.booking_status)}
            </span>
          </div>
        </div>

        <div className="md:col-span-6 space-y-2 text-xs p-4 rounded-2xl bg-white/[0.03] border border-white/10">
          {booking.price_snapshot.perPersonPrice !== null ? (
            <div className="flex justify-between gap-3">
              <span className="text-[#E8CBD8]">
                Price Per Person ({formatINR(booking.price_snapshot.perPersonPrice)} ×{" "}
                {booking.traveller_count})
              </span>
              <span className="font-mono text-[#FFFDFE]">
                {formatINR(booking.price_snapshot.baseSubtotal)}
              </span>
            </div>
          ) : (
            booking.price_snapshot.costBreakdown?.map((item, idx) => (
              <div key={idx} className="flex justify-between gap-3 text-[11px]">
                <span className="text-[#E8CBD8]/90">{item.label}</span>
                <span className="font-mono text-[#FFFDFE]">{formatINR(item.amount)}</span>
              </div>
            ))
          )}

          {booking.selected_addons.length > 0 && (
            <div className="space-y-1 pt-1.5 border-t border-white/5">
              {booking.selected_addons.map((addon) => (
                <div key={addon.id} className="flex justify-between gap-3 text-[#FFD1E3]">
                  <span>+ Additional Charge: {addon.name}</span>
                  <span className="font-mono">{formatINR(addon.totalPrice)}</span>
                </div>
              ))}
            </div>
          )}

          {booking.price_snapshot.discountAmount > 0 && (
            <div className="flex justify-between gap-3 text-[#FF9FC7]">
              <span>{booking.price_snapshot.discountReason || "Discount Applied"}</span>
              <span className="font-mono">
                −{formatINR(booking.price_snapshot.discountAmount)}
              </span>
            </div>
          )}

          <div className="flex justify-between gap-3">
            <span className="text-[#E8CBD8]/80">
              Taxes ({booking.price_snapshot.taxRatePercent}% GST)
            </span>
            <span className="font-mono text-[#FFFDFE]">
              {formatINR(booking.price_snapshot.taxAmount)}
            </span>
          </div>

          <div className="pt-2.5 mt-1 border-t border-white/10 space-y-1.5">
            <div className="flex justify-between gap-3 font-mono">
              <span className="text-[#E8CBD8]/80">Total Booking Amount</span>
              <span className="text-[#FFFDFE] font-semibold">
                {formatINR(totalAmount)}
              </span>
            </div>
            {amountPaid > 0 && (
              <div className="flex justify-between gap-3 font-mono">
                <span className="text-emerald-300">Amount Paid So Far</span>
                <span className="text-emerald-200 font-semibold" data-testid="payment-amount-paid">
                  {formatINR(amountPaid)}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-3 font-mono">
              <span className="text-[#E8CBD8]/80">
                {partiallyPaid
                  ? "Remaining Balance Payable Now"
                  : selectedPlan === "advance"
                    ? "Remaining Balance Payable Later"
                    : "Remaining Balance"}
              </span>
              <span className="text-[#FFD1E3]" data-testid="payment-remaining-balance">
                {formatINR(
                  fullyPaid
                    ? 0
                    : partiallyPaid
                      ? planBreakdown.remainingBalanceBefore
                      : planBreakdown.remainingBalanceAfterPayment
                )}
              </span>
            </div>
          </div>

          <div className="pt-3 mt-2 border-t border-white/15 flex items-baseline justify-between gap-3">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8]">
              {fullyPaid ? "Total Settled" : "Payable Now"}
            </span>
            <span
              className="font-display font-extrabold text-2xl text-[#FFD1E3]"
              data-testid="payment-final-amount"
            >
              {formatINR(fullyPaid ? totalAmount : planBreakdown.amountPayableNow)}
            </span>
          </div>
        </div>
      </div>

      {/* Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-white/10">
        <div className="text-xs text-[#E8CBD8]/80 max-w-xl">
          {fullyPaid ? (
            <span>
              Paid {formatINR(totalAmount)} via{" "}
              {isDemoMode ? "Demo Checkout (Simulated)" : "Cashfree Sandbox (TEST MODE)"} (Ref:{" "}
              <strong className="text-[#FFFDFE] font-mono">
                {booking.gateway_payment_id || booking.gateway_order_id || "Verified"}
              </strong>
              ).
            </span>
          ) : partiallyPaid ? (
            <span>
              Advance deposit of <strong className="text-emerald-200">{formatINR(amountPaid)}</strong> verified. Pay the remaining balance of{" "}
              <strong className="text-[#FFD1E3]">{formatINR(planBreakdown.amountPayableNow)}</strong> now via Cashfree Sandbox (TEST MODE).
            </span>
          ) : booking.booking_status === "cancelled" || booking.booking_status === "rejected" ? (
            <span>
              This booking is marked{" "}
              <strong className="text-[#FFFDFE]">
                {formatBookingStatusLabel(booking.booking_status)}
              </strong>{" "}
              and cannot be paid.
            </span>
          ) : (
            <span>
              Clicking Pay Now opens Tripora Payment Method Selection (UPI, Cards &amp; Net Banking) with Cashfree Sandbox hosted checkout for{" "}
              <strong className="text-[#FFD1E3]">{formatINR(planBreakdown.amountPayableNow)}</strong>.
            </span>
          )}
          {booking.payment_failure_reason && !fullyPaid && (
            <p className="text-[11px] font-mono text-rose-200 mt-1">
              Last gateway notice: {booking.payment_failure_reason}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 flex-shrink-0">
          {showDossierLink && (
            <Link
              href={`/bookings/${encodeURIComponent(booking.id)}${tokenQuery}`}
              className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
            >
              Open Booking Dossier →
            </Link>
          )}

          {fullyPaid && (
            <Link
              href={`/bookings/${encodeURIComponent(booking.id)}/payment-success${tokenQuery}`}
              className="btn-tripora-cta !py-3 !px-6 !text-xs whitespace-nowrap"
            >
              View Payment Receipt →
            </Link>
          )}

          {canInitiatePayment && (
            <Link
              href={`/bookings/${encodeURIComponent(booking.id)}/checkout${
                tokenQuery
                  ? `${tokenQuery}&plan=${encodeURIComponent(planBreakdown.attemptPlan)}`
                  : `?plan=${encodeURIComponent(planBreakdown.attemptPlan)}`
              }`}
              data-testid="btn-pay-now"
              className="btn-tripora-cta !py-3.5 !px-7 !text-xs whitespace-nowrap"
            >
              {buttonLabel}
            </Link>
          )}
        </div>
      </div>

      {booking.payments && booking.payments.length > 0 && (
        <div className="pt-3 border-t border-white/10 space-y-2">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7] block">
            Payment Transaction Attempts • TEST / DEMO ({booking.payments.length})
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
            {booking.payments.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="text-[#FFD1E3] text-[10px] uppercase block">
                    {p.is_demo || p.provider === "demo_mode"
                      ? "[DEMO] "
                      : p.provider === "cashfree_sandbox"
                        ? "[CASHFREE SANDBOX TEST] "
                        : "[HISTORICAL TEST] "}
                    {p.payment_method ? `${formatPaymentMethodLabel(p.payment_method)} • ` : ""}
                    {formatPaymentPlanLabel(p.payment_plan, advancePercent)} •{" "}
                    {formatINR(p.amount_inr)}
                  </span>
                  <span className="text-[#FFFDFE] block truncate">{p.order_id}</span>
                  {p.payment_id && (
                    <span className="text-[#E8CBD8]/70 text-[10px] block truncate">
                      {p.payment_id}
                    </span>
                  )}
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/15 uppercase text-[10px] text-[#FFD1E3] flex-shrink-0">
                  {p.failure_code === "USER_DROPPED" ? "USER_DROPPED" : p.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
