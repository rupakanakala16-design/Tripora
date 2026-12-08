import type {
  OptionalAddon,
  PaymentAttemptPlan,
  PaymentPlan,
  PriceSnapshot,
  SelectedAddonSnapshot,
  TravelPackage,
  TripQuotation,
} from "./booking-types";

export const DEFAULT_ADVANCE_PERCENT = 20;

export function getAdvancePaymentPercent(overridePercent?: number | null): number {
  if (
    typeof overridePercent === "number" &&
    Number.isFinite(overridePercent) &&
    overridePercent > 0 &&
    overridePercent < 100
  ) {
    return Math.round(overridePercent);
  }
  const rawEnv =
    (typeof process !== "undefined" ? process.env.TRIPORA_ADVANCE_PERCENT : undefined) ||
    (typeof process !== "undefined" ? process.env.NEXT_PUBLIC_TRIPORA_ADVANCE_PERCENT : undefined);
  const parsed = Number(rawEnv);
  if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 90) {
    return Math.round(parsed);
  }
  return DEFAULT_ADVANCE_PERCENT;
}

export function calculatePaymentAmounts(input: {
  totalAmount: number;
  amountPaid?: number;
  requestedPlan?: PaymentAttemptPlan;
  advancePercent?: number | null;
}): {
  totalAmount: number;
  amountPaid: number;
  advancePercent: number;
  advanceAmount: number;
  remainingBalanceBefore: number;
  effectiveBookingPlan: PaymentPlan;
  attemptPlan: PaymentAttemptPlan;
  amountPayableNow: number;
  remainingBalanceAfterPayment: number;
} {
  const totalAmount = Math.max(0, Math.round(Number(input.totalAmount) || 0));
  const amountPaid = Math.min(totalAmount, Math.max(0, Math.round(Number(input.amountPaid) || 0)));
  const advancePercent = getAdvancePaymentPercent(input.advancePercent);
  const advanceAmount =
    totalAmount > 0 ? Math.max(1, Math.round((totalAmount * advancePercent) / 100)) : 0;
  const remainingBalanceBefore = Math.max(0, totalAmount - amountPaid);

  // Once any advance deposit has been received, only the exact remaining balance is payable
  if (amountPaid > 0 && remainingBalanceBefore > 0) {
    return {
      totalAmount,
      amountPaid,
      advancePercent,
      advanceAmount,
      remainingBalanceBefore,
      effectiveBookingPlan: "advance",
      attemptPlan: "remaining_balance",
      amountPayableNow: remainingBalanceBefore,
      remainingBalanceAfterPayment: 0,
    };
  }

  if (amountPaid >= totalAmount && totalAmount > 0) {
    return {
      totalAmount,
      amountPaid,
      advancePercent,
      advanceAmount,
      remainingBalanceBefore: 0,
      effectiveBookingPlan: "full",
      attemptPlan: "full",
      amountPayableNow: 0,
      remainingBalanceAfterPayment: 0,
    };
  }

  if (input.requestedPlan === "advance") {
    const remainingAfterAdvance = Math.max(0, totalAmount - advanceAmount);
    return {
      totalAmount,
      amountPaid: 0,
      advancePercent,
      advanceAmount,
      remainingBalanceBefore: totalAmount,
      effectiveBookingPlan: "advance",
      attemptPlan: "advance",
      amountPayableNow: advanceAmount,
      remainingBalanceAfterPayment: remainingAfterAdvance,
    };
  }

  return {
    totalAmount,
    amountPaid: 0,
    advancePercent,
    advanceAmount,
    remainingBalanceBefore: totalAmount,
    effectiveBookingPlan: "full",
    attemptPlan: "full",
    amountPayableNow: totalAmount,
    remainingBalanceAfterPayment: 0,
  };
}

export function resolveSelectedAddons(
  availableAddons: OptionalAddon[],
  selectedIds: string[],
  travellerCount: number
): { addons: SelectedAddonSnapshot[]; addonsTotal: number } {
  const uniqueIds = new Set(selectedIds);
  const addonsById = new Map(availableAddons.map((a) => [a.id, a]));
  const resolved: SelectedAddonSnapshot[] = [];
  let addonsTotal = 0;

  for (const id of uniqueIds) {
    const addon = addonsById.get(id);
    if (!addon) continue;
    const totalPrice =
      addon.pricingMode === "per_person" ? addon.price * travellerCount : addon.price;
    resolved.push({
      id: addon.id,
      name: addon.name,
      pricingMode: addon.pricingMode,
      unitPrice: addon.price,
      totalPrice,
    });
    addonsTotal += totalPrice;
  }

  return { addons: resolved, addonsTotal };
}

export function calculatePackagePriceSnapshot(
  pkg: TravelPackage,
  travellerCount: number,
  selectedAddonIds: string[] = []
): {
  priceSnapshot: PriceSnapshot;
  selectedAddons: SelectedAddonSnapshot[];
} {
  const safeCount = Math.max(1, Math.floor(travellerCount));
  const baseSubtotal = Math.round(pkg.price_per_person * safeCount);
  const qualifiesGroupDiscount = safeCount >= pkg.group_discount_threshold;
  const discountAmount = qualifiesGroupDiscount
    ? Math.round((baseSubtotal * pkg.group_discount_percent) / 100)
    : 0;

  const { addons, addonsTotal } = resolveSelectedAddons(
    pkg.optional_addons || [],
    selectedAddonIds,
    safeCount
  );

  const taxableAmount = Math.max(0, baseSubtotal - discountAmount + addonsTotal);
  const taxAmount = Math.round((taxableAmount * pkg.tax_rate_percent) / 100);
  const finalAmount = taxableAmount + taxAmount;

  return {
    selectedAddons: addons,
    priceSnapshot: {
      currency: "INR",
      pricingLabel: `${pkg.duration_days} Days / ${pkg.duration_nights} Nights Package`,
      perPersonPrice: pkg.price_per_person,
      travellerCount: safeCount,
      baseSubtotal,
      addonsTotal,
      discountAmount,
      discountReason: qualifiesGroupDiscount
        ? `${pkg.group_discount_percent}% Group Discovery Privilege (${pkg.group_discount_threshold}+ travellers)`
        : undefined,
      taxRatePercent: pkg.tax_rate_percent,
      taxAmount,
      finalAmount,
    },
  };
}

export function calculateQuotationPriceSnapshot(
  quotation: TripQuotation,
  travellerCount: number,
  selectedAddonIds: string[] = []
): {
  priceSnapshot: PriceSnapshot;
  selectedAddons: SelectedAddonSnapshot[];
} {
  const safeCount = Math.max(1, Math.floor(travellerCount));
  const { addons, addonsTotal } = resolveSelectedAddons(
    quotation.optional_addons || [],
    selectedAddonIds,
    safeCount
  );

  const addonTax = addonsTotal > 0 ? Math.round(addonsTotal * 0.05) : 0;
  const finalAmount = Math.round(quotation.agreed_price + addonsTotal + addonTax);

  return {
    selectedAddons: addons,
    priceSnapshot: {
      currency: "INR",
      pricingLabel: "Accepted Owner Custom Quotation",
      perPersonPrice: null,
      travellerCount: safeCount,
      baseSubtotal: quotation.subtotal_amount,
      addonsTotal,
      discountAmount: quotation.discount_amount,
      discountReason:
        quotation.discount_amount > 0 ? "Owner Concierge Privilege Discount" : undefined,
      taxRatePercent: 5,
      taxAmount: quotation.tax_amount + addonTax,
      finalAmount,
      costBreakdown: quotation.cost_breakdown,
    },
  };
}
