import type { BookingRecord, PaymentPlan } from "./booking-types";

export function scrollToTravellerDetailsForm(): void {
  if (typeof document === "undefined") return;
  const el = document.getElementById("traveller-details-form");
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

export async function verifySavedBookingAndBuildCheckoutUrl(input: {
  booking: BookingRecord | null | undefined;
  accessToken: string | null | undefined;
  paymentPlan: PaymentPlan;
}): Promise<
  | { ok: true; checkoutUrl: string }
  | { ok: false; error: string }
> {
  const { booking, accessToken, paymentPlan } = input;
  if (!booking?.id || !booking?.booking_reference || !accessToken) {
    return {
      ok: false,
      error: "Booking response did not include a valid reservation reference.",
    };
  }

  try {
    sessionStorage.setItem(`tripora_booking_token_${booking.id}`, accessToken);
  } catch {
    // Ignore sessionStorage restrictions
  }

  const verifyUrl = `/api/bookings/${encodeURIComponent(booking.id)}?token=${encodeURIComponent(
    accessToken
  )}`;
  try {
    const verifyRes = await fetch(verifyUrl, { cache: "no-store" });
    const verifyJson = await verifyRes.json().catch(() => null);
    if (
      !verifyRes.ok ||
      !verifyJson?.booking?.id ||
      verifyJson.booking.booking_reference !== booking.booking_reference
    ) {
      return {
        ok: false,
        error:
          verifyJson?.error ||
          `Could not verify saved reservation (${booking.booking_reference}). Please check My Bookings.`,
      };
    }
  } catch {
    return {
      ok: false,
      error: "Network error verifying saved reservation before opening payment checkout.",
    };
  }

  const checkoutUrl = `/bookings/${encodeURIComponent(
    booking.id
  )}/checkout?token=${encodeURIComponent(accessToken)}&plan=${encodeURIComponent(paymentPlan)}`;
  return { ok: true, checkoutUrl };
}
