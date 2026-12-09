import type { BookingRecord, PaymentPlan } from "./booking-types";

export function scrollToTravellerDetailsForm(): void {
  if (typeof document === "undefined") return;
  const el = document.getElementById("traveller-details-form");
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

export async function fetchAuthorizedBookingClient(
  bookingId: string,
  accessToken?: string | null
): Promise<{
  status: number;
  ok: boolean;
  booking?: BookingRecord;
  storage?: "supabase" | "local";
  error?: string;
}> {
  const cleanId = (bookingId || "").trim();
  const tk = (accessToken || "").trim();
  const tokenQuery = tk ? `?token=${encodeURIComponent(tk)}` : "";
  const tokenAmp = tk ? `&token=${encodeURIComponent(tk)}` : "";

  const primaryRes = await fetch(
    `/api/bookings/${encodeURIComponent(cleanId)}${tokenQuery}`,
    { cache: "no-store" }
  );
  const primaryJson = await primaryRes.json().catch(() => null);

  if (primaryRes.ok && primaryJson?.booking) {
    return {
      status: primaryRes.status,
      ok: true,
      booking: primaryJson.booking as BookingRecord,
      storage: primaryJson.storage,
    };
  }

  // Fallback for multi-container serverless deployments when local fallback storage lives in /api/bookings
  if (primaryRes.status === 404) {
    const fallbackRes = await fetch(
      `/api/bookings?bookingId=${encodeURIComponent(cleanId)}${tokenAmp}`,
      { cache: "no-store" }
    );
    const fallbackJson = await fallbackRes.json().catch(() => null);
    if (fallbackRes.ok && fallbackJson?.booking) {
      return {
        status: fallbackRes.status,
        ok: true,
        booking: fallbackJson.booking as BookingRecord,
        storage: fallbackJson.storage,
      };
    }
    return {
      status: fallbackRes.status,
      ok: false,
      error:
        fallbackJson?.error ||
        primaryJson?.error ||
        "Booking not found.",
    };
  }

  return {
    status: primaryRes.status,
    ok: false,
    error: primaryJson?.error || "Unable to fetch booking details.",
  };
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

  try {
    const verifyRes = await fetchAuthorizedBookingClient(booking.id, accessToken);
    if (
      !verifyRes.ok ||
      !verifyRes.booking?.id ||
      verifyRes.booking.booking_reference !== booking.booking_reference
    ) {
      return {
        ok: false,
        error:
          verifyRes.error ||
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
