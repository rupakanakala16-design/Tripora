"use client";

import React from "react";
import Link from "next/link";
import { calculatePaymentAmounts, getAdvancePaymentPercent } from "@/lib/booking-pricing";
import {
  formatINR,
  type PaymentPlan,
  type PriceSnapshot,
  type SelectedAddonSnapshot,
} from "@/lib/booking-types";

interface BookingSummaryCardProps {
  destinationName: string;
  tripTitle: string;
  bookingTypeLabel: string;
  departureDate: string;
  returnDate?: string | null;
  travellerCount: number;
  selectedAddons: SelectedAddonSnapshot[];
  priceSnapshot: PriceSnapshot;
  paymentPlan?: PaymentPlan;
  onPaymentPlanChange?: (plan: PaymentPlan) => void;
  ctaLabel: string;
  submitting: boolean;
  disabled?: boolean;
  disabledReason?: string;
  errorMessage?: string | null;
  duplicateBookingHref?: string | null;
  onSubmit: () => void;
}

export default function BookingSummaryCard({
  destinationName,
  tripTitle,
  bookingTypeLabel,
  departureDate,
  returnDate,
  travellerCount,
  selectedAddons,
  priceSnapshot,
  paymentPlan = "full",
  onPaymentPlanChange,
  ctaLabel,
  submitting,
  disabled = false,
  disabledReason,
  errorMessage,
  duplicateBookingHref,
  onSubmit,
}: BookingSummaryCardProps) {
  const advancePercent = getAdvancePaymentPercent();
  const planBreakdown = calculatePaymentAmounts({
    totalAmount: priceSnapshot.finalAmount,
    amountPaid: 0,
    requestedPlan: paymentPlan,
    advancePercent,
  });

  return (
    <aside className="bento-card-glass p-6 sm:p-7 space-y-5 lg:sticky lg:top-8">
      <div className="pb-3 border-b border-white/10">
        <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
          {bookingTypeLabel}
        </span>
        <h3 className="font-display font-bold text-xl text-[#FFFDFE] mt-1">
          Booking Summary
        </h3>
      </div>

      {/* Trip Metadata */}
      <div className="space-y-2.5 text-xs">
        <div className="flex justify-between gap-3">
          <span className="font-mono text-[#E8CBD8]/75">Destination</span>
          <span className="font-semibold text-[#FFFDFE] text-right">{destinationName}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="font-mono text-[#E8CBD8]/75">Experience</span>
          <span className="font-semibold text-[#FFD1E3] text-right max-w-[60%] truncate">
            {tripTitle}
          </span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="font-mono text-[#E8CBD8]/75">Departure</span>
          <span className="font-mono text-[#FFFDFE]">
            {departureDate || "Select a date"}
          </span>
        </div>
        {returnDate && (
          <div className="flex justify-between gap-3">
            <span className="font-mono text-[#E8CBD8]/75">Return</span>
            <span className="font-mono text-[#FFFDFE]">{returnDate}</span>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <span className="font-mono text-[#E8CBD8]/75">Travellers</span>
          <span className="font-mono text-[#FFFDFE]">
            {travellerCount} {travellerCount === 1 ? "Guest" : "Guests"}
          </span>
        </div>
      </div>

      {/* Price Breakdown in INR */}
      <div className="pt-4 border-t border-white/10 space-y-2.5 text-xs">
        {priceSnapshot.perPersonPrice !== null ? (
          <div className="flex justify-between gap-3">
            <span className="text-[#E8CBD8]">
              {formatINR(priceSnapshot.perPersonPrice)} × {travellerCount}{" "}
              {travellerCount === 1 ? "traveller" : "travellers"}
            </span>
            <span className="font-mono text-[#FFFDFE]">
              {formatINR(priceSnapshot.baseSubtotal)}
            </span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {priceSnapshot.costBreakdown?.map((item, idx) => (
              <div key={idx} className="flex justify-between gap-3 text-[11px]">
                <span className="text-[#E8CBD8]/90">{item.label}</span>
                <span className="font-mono text-[#FFFDFE]">{formatINR(item.amount)}</span>
              </div>
            ))}
          </div>
        )}

        {selectedAddons.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-white/5">
            {selectedAddons.map((addon) => (
              <div key={addon.id} className="flex justify-between gap-3">
                <span className="text-[#FFD1E3]">+ {addon.name}</span>
                <span className="font-mono text-[#FFFDFE]">{formatINR(addon.totalPrice)}</span>
              </div>
            ))}
          </div>
        )}

        {priceSnapshot.discountAmount > 0 && (
          <div className="flex justify-between gap-3 text-[#FF9FC7]">
            <span>{priceSnapshot.discountReason || "Concierge Discount"}</span>
            <span className="font-mono">−{formatINR(priceSnapshot.discountAmount)}</span>
          </div>
        )}

        <div className="flex justify-between gap-3">
          <span className="text-[#E8CBD8]/80">
            Taxes &amp; Fees ({priceSnapshot.taxRatePercent}% GST)
          </span>
          <span className="font-mono text-[#FFFDFE]">
            {formatINR(priceSnapshot.taxAmount)}
          </span>
        </div>
      </div>

      {/* Full vs Advance Payment Option Selector */}
      {onPaymentPlanChange && (
        <div className="pt-4 border-t border-white/10 space-y-2.5">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7] block">
            Choose Payment Option
          </span>
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              data-testid="summary-plan-full"
              onClick={() => onPaymentPlanChange("full")}
              className={`p-3 rounded-2xl border text-left transition-all ${
                paymentPlan === "full"
                  ? "bg-[#FF9FC7]/15 border-[#FF9FC7]"
                  : "bg-white/[0.03] border-white/15 hover:bg-white/[0.07]"
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#FFFDFE]">Full Payment (100%)</span>
                <span className="font-mono font-bold text-[#FFD1E3]">
                  {formatINR(planBreakdown.totalAmount)}
                </span>
              </div>
              <p className="text-[10px] text-[#E8CBD8]/70 mt-0.5">
                Pay complete amount now • ₹0 remaining later
              </p>
            </button>

            <button
              type="button"
              data-testid="summary-plan-advance"
              onClick={() => onPaymentPlanChange("advance")}
              className={`p-3 rounded-2xl border text-left transition-all ${
                paymentPlan === "advance"
                  ? "bg-[#FF9FC7]/15 border-[#FF9FC7]"
                  : "bg-white/[0.03] border-white/15 hover:bg-white/[0.07]"
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#FFFDFE]">
                  Advance Deposit ({advancePercent}%)
                </span>
                <span className="font-mono font-bold text-[#FFD1E3]">
                  {formatINR(planBreakdown.advanceAmount)}
                </span>
              </div>
              <p className="text-[10px] text-[#E8CBD8]/70 mt-0.5">
                Remaining {formatINR(planBreakdown.totalAmount - planBreakdown.advanceAmount)} payable later
              </p>
            </button>
          </div>
        </div>
      )}

      {/* Total & Payable Now */}
      <div className="pt-4 border-t border-white/15 space-y-2">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="font-mono text-[#E8CBD8]/75">Total Booking Amount</span>
          <span className="font-mono text-[#FFFDFE]" data-testid="booking-final-total">
            {formatINR(priceSnapshot.finalAmount)}
          </span>
        </div>
        {paymentPlan === "advance" && (
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-mono text-[#E8CBD8]/75">Remaining Later</span>
            <span className="font-mono text-[#FFD1E3]">
              {formatINR(planBreakdown.remainingBalanceAfterPayment)}
            </span>
          </div>
        )}
        <div className="flex items-baseline justify-between pt-1">
          <div>
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] block">
              {paymentPlan === "advance"
                ? `Payable Now (${advancePercent}% Advance)`
                : "Payable Now"}
            </span>
            <span className="text-[10px] font-mono text-[#FF9FC7]">
              Server-verified in INR (₹)
            </span>
          </div>
          <span
            className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFFDFE]"
            data-testid="booking-payable-now"
          >
            {formatINR(planBreakdown.amountPayableNow)}
          </span>
        </div>
      </div>

      {disabledReason && (
        <div className="p-3 rounded-xl bg-[#FF6FAE]/15 border border-[#FF6FAE]/40 text-xs text-[#FFD1E3]">
          {disabledReason}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          data-testid="summary-error-alert"
          className="p-3.5 rounded-xl bg-rose-500/18 border border-rose-400/50 text-xs font-mono text-rose-100 space-y-2.5"
        >
          <p>{errorMessage}</p>
          {duplicateBookingHref && (
            <Link
              href={duplicateBookingHref}
              data-testid="summary-resume-duplicate-link"
              className="btn-tripora-cta w-full justify-center !py-2 !px-4 !text-[11px]"
            >
              Resume &amp; Pay Existing Booking →
            </Link>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onSubmit}
        disabled={submitting || disabled}
        className="btn-tripora-cta w-full justify-center !py-3.5 disabled:opacity-50 disabled:cursor-not-allowed"
        id="btn-submit-booking"
      >
        {submitting ? "Saving Reservation & Opening Checkout..." : ctaLabel}
      </button>

      <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 text-[11px] font-mono text-[#E8CBD8]/85 leading-relaxed">
        Saves and verifies your reservation reference, then opens{" "}
        <span className="text-[#FFD1E3]">Payment Method Selection</span> (UPI, Cards &amp; Net Banking) automatically.
      </div>
    </aside>
  );
}
