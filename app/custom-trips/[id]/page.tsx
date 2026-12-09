"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { calculateQuotationPriceSnapshot } from "@/lib/booking-pricing";
import {
  scrollToTravellerDetailsForm,
  verifySavedBookingAndBuildCheckoutUrl,
} from "@/lib/booking-checkout-client";
import {
  formatCustomQuotationStatusLabel,
  formatINR,
  type BookingRecord,
  type CustomTripRequest,
  type PaymentPlan,
} from "@/lib/booking-types";
import { resolveDestinationImage } from "@/lib/destinations";
import BookingHeader from "../../components/BookingHeader";
import BookingSummaryCard from "../../components/BookingSummaryCard";
import ItineraryDayCard from "../../components/ItineraryDayCard";
import CashfreePaymentPanel from "../../components/CashfreePaymentPanel";
import TravellerDetailsForm, { type TravellerFormState } from "../../components/TravellerDetailsForm";

function makeQuoteBookingIdempotencyKey(quotationId: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  return `quote_${quotationId}_${rand}`;
}

export default function CustomerQuotationDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const requestId = params?.id || "";
  const checkoutRef = useRef<HTMLDivElement | null>(null);
  const paymentSectionRef = useRef<HTMLDivElement | null>(null);

  const [requestData, setRequestData] = useState<CustomTripRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [responding, setResponding] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [changeMessage, setChangeMessage] = useState("");

  // Checkout state
  const [showCheckout, setShowCheckout] = useState(false);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [checkoutDepartureDate, setCheckoutDepartureDate] = useState("");
  const [checkoutReturnDate, setCheckoutReturnDate] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [duplicateBookingId, setDuplicateBookingId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [selectedPaymentPlan, setSelectedPaymentPlan] = useState<PaymentPlan>("full");
  const [savedBooking, setSavedBooking] = useState<BookingRecord | null>(null);
  const [savedAccessToken, setSavedAccessToken] = useState<string>("");

  const [form, setForm] = useState<TravellerFormState>({
    fullName: "",
    email: "",
    phone: "",
    travellerCount: 2,
    additionalTravellers: [""],
    bookingNotes: "",
  });

  useEffect(() => {
    let active = true;
    const loadDetail = async () => {
      if (!requestId) return;
      try {
        const res = await fetch(`/api/custom-trips/${encodeURIComponent(requestId)}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setErrorStatus(res.status);
          setErrorMsg(json.error || "Unable to load custom trip quotation.");
          return;
        }
        const loaded = json.request as CustomTripRequest;
        setRequestData(loaded);
        setCheckoutDepartureDate(loaded.preferred_start_date);
        setCheckoutReturnDate(loaded.preferred_end_date);
        if (loaded.quotation?.status === "accepted" && loaded.status !== "booked") {
          setIdempotencyKey(makeQuoteBookingIdempotencyKey(loaded.quotation.id));
        }
        const safeCount = Math.max(1, loaded.travelers_count || 2);
        setForm((prev) => ({
          ...prev,
          fullName: prev.fullName || loaded.contact_name || "",
          email: prev.email || loaded.contact_email || "",
          phone: prev.phone || loaded.contact_phone || "",
          travellerCount: safeCount,
          additionalTravellers: Array.from({ length: Math.max(0, safeCount - 1) }).map(
            (_, i) => prev.additionalTravellers[i] || ""
          ),
        }));
      } catch {
        if (active) {
          setErrorMsg("Network error loading quotation details.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadDetail();
    return () => {
      active = false;
    };
  }, [requestId]);

  const quotationPricing = useMemo(() => {
    if (!requestData?.quotation) return null;
    return calculateQuotationPriceSnapshot(
      requestData.quotation,
      form.travellerCount,
      selectedAddonIds
    );
  }, [requestData, form.travellerCount, selectedAddonIds]);

  const handleDecision = async (decision: "accept" | "request_changes" | "decline") => {
    if (!requestData?.quotation) return;
    if (decision === "request_changes" && changeMessage.trim().length < 5) {
      setErrorMsg("Please enter at least 5 characters explaining the requested changes.");
      return;
    }

    setResponding(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await fetch(`/api/custom-trips/${encodeURIComponent(requestData.id)}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quotationId: requestData.quotation.id,
          decision,
          changeMessage: decision === "request_changes" ? changeMessage.trim() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Unable to submit quotation response.");
        return;
      }

      const updated = json.request as CustomTripRequest;
      setRequestData(updated);
      setChangeOpen(false);
      setChangeMessage("");

      if (decision === "accept") {
        setStatusMsg("Quotation accepted! You can finalize your custom trip reservation below.");
        setShowCheckout(true);
        if (updated.quotation) {
          setIdempotencyKey(makeQuoteBookingIdempotencyKey(updated.quotation.id));
        }
        setTimeout(() => {
          checkoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 120);
      } else if (decision === "request_changes") {
        setStatusMsg("Change request sent to the owner concierge team.");
      } else {
        setStatusMsg("Quotation declined. Booking is permanently disabled for this quote.");
        setShowCheckout(false);
      }
    } catch {
      setErrorMsg("Network error submitting quotation response.");
    } finally {
      setResponding(false);
    }
  };

  const validateCheckout = (): boolean => {
    const errors: Record<string, string> = {};
    if (form.fullName.trim().length < 2) {
      errors.fullName = "Please enter primary traveller full name.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
      errors.email = "Please enter a valid email address.";
    }
    const digits = form.phone.replace(/[^0-9]/g, "");
    if (digits.length < 8 || digits.length > 15) {
      errors.phone = "Please enter a valid contact phone number (8–15 digits).";
    }
    for (let i = 0; i < form.travellerCount - 1; i++) {
      if ((form.additionalTravellers[i] || "").trim().length < 2) {
        errors[`additional_${i}`] = `Please enter full name for Traveller #${i + 2}.`;
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCompleteBooking = async () => {
    if (!requestData?.quotation) return;
    setBookingError(null);
    setDuplicateBookingId(null);
    if (!validateCheckout()) {
      setBookingError("Please fix the highlighted fields before completing checkout.");
      scrollToTravellerDetailsForm();
      return;
    }

    setSubmittingBooking(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingType: "custom_trip",
          idempotencyKey,
          customRequestId: requestData.id,
          quotationId: requestData.quotation.id,
          departureDate: checkoutDepartureDate,
          returnDate: checkoutReturnDate,
          travellerCount: form.travellerCount,
          primaryContact: {
            fullName: form.fullName,
            email: form.email,
            phone: form.phone,
          },
          additionalTravellers: form.additionalTravellers
            .slice(0, Math.max(0, form.travellerCount - 1))
            .map((name) => ({ fullName: name })),
          bookingNotes: form.bookingNotes,
          selectedAddonIds,
          paymentPlan: selectedPaymentPlan,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          router.push(
            `/login?redirect=${encodeURIComponent(`/custom-trips/${encodeURIComponent(requestId)}`)}`
          );
          return;
        }
        setBookingError(json.error || "Unable to complete custom trip booking.");
        if (typeof json.duplicateBookingId === "string" && json.duplicateBookingId) {
          setDuplicateBookingId(json.duplicateBookingId);
        }
        if (res.status !== 409) {
          setIdempotencyKey(makeQuoteBookingIdempotencyKey(requestData.quotation.id));
        }
        setSubmittingBooking(false);
        return;
      }

      const created = json.booking as BookingRecord;
      const accessToken = json.accessToken as string;
      const verification = await verifySavedBookingAndBuildCheckoutUrl({
        booking: created,
        accessToken,
        paymentPlan: selectedPaymentPlan,
      });
      if (!verification.ok) {
        setBookingError(verification.error);
        setSubmittingBooking(false);
        return;
      }

      setSavedBooking(created);
      setSavedAccessToken(accessToken);
      router.push(verification.checkoutUrl);
    } catch {
      setBookingError("Network error completing reservation.");
      setSubmittingBooking(false);
    }
  };

  const quote = requestData?.quotation || null;
  const canRespond = Boolean(
    quote &&
      (quote.status === "sent" || quote.status === "owner_approved")
  );
  const canBook = Boolean(quote && quote.status === "accepted" && requestData?.status !== "booked");

  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <BookingHeader subtitle="CUSTOM QUOTATION DOSSIER" activeNav="custom-trips" />

      <div className="relative z-10 max-w-6xl mx-auto px-6 sm:px-10 py-10 space-y-8">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/custom-trips"
            className="text-xs font-mono uppercase tracking-wider text-[#FF9FC7] hover:text-[#FFD1E3]"
          >
            ← All Custom Trip Requests
          </Link>
        </div>

        {loading ? (
          <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
            Loading quotation details...
          </div>
        ) : !requestData ? (
          <div className="bento-card-glass p-10 text-center space-y-4">
            <span className="text-[11px] font-mono uppercase tracking-widest text-[#FF6FAE] block">
              {errorStatus === 403 ? "ACCESS RESTRICTED (403)" : "NOT FOUND (404)"}
            </span>
            <h1 className="font-display font-bold text-2xl text-[#FFFDFE]">
              {errorMsg || "Unable to access this custom trip request."}
            </h1>
            <Link href="/custom-trips" className="btn-tripora-cta inline-flex !py-2.5 !px-6 !text-xs">
              Return to Custom Trips →
            </Link>
          </div>
        ) : (
          <>
            {statusMsg && (
              <div className="p-4 rounded-2xl bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-xs font-mono text-[#FFD1E3]">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div className="p-4 rounded-2xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3]">
                {errorMsg}
              </div>
            )}

            {/* Request Header Card */}
            <section className="bento-card-glass p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex items-center gap-5">
                <div className="relative w-20 h-20 rounded-2xl overflow-hidden border border-white/15 flex-shrink-0">
                  <Image
                    src={resolveDestinationImage(
                      requestData.destination_id,
                      requestData.destination_image
                    )}
                    alt={requestData.destination_name}
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                      {requestData.destination_name}
                    </span>
                    {requestData.request_reference && (
                      <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/15 text-[#E8CBD8]">
                        {requestData.request_reference}
                      </span>
                    )}
                    <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-[#FFD1E3] uppercase">
                      {formatCustomQuotationStatusLabel(requestData.status)}
                    </span>
                  </div>
                  <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFFDFE] mt-1">
                    {requestData.title}
                  </h1>
                  <p className="text-xs font-mono text-[#E8CBD8]/80 mt-1">
                    {requestData.preferred_start_date} → {requestData.preferred_end_date} (
                    {requestData.days_count || 4} days) • {requestData.travelers_count} Travellers
                  </p>
                </div>
              </div>

              {canBook && !showCheckout && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCheckout(true);
                    setTimeout(() => {
                      checkoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }, 100);
                  }}
                  className="btn-tripora-cta !py-3 !px-6 !text-xs self-start md:self-auto"
                >
                  Proceed to Booking →
                </button>
              )}
            </section>

            {/* Submitted Preferences Overview */}
            <section className="bento-card-glass p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                  Traveller Contact
                </span>
                <p className="text-[#FFFDFE] mt-1 font-medium">
                  {requestData.contact_name || "Guest Traveller"}
                </p>
                <p className="text-[#E8CBD8]/75 font-mono text-[11px]">
                  {requestData.contact_email || "—"} • {requestData.contact_phone || "—"}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                  Stay &amp; Transport
                </span>
                <p className="text-[#FFFDFE] mt-1">
                  {requestData.accommodation_preference || "Concierge Curated"}
                </p>
                <p className="text-[#E8CBD8]/75 text-[11px]">
                  {requestData.transport_preference || "Private Transfers"}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                  Experiences &amp; Mood
                </span>
                <p className="text-[#FFFDFE] mt-1">
                  {requestData.activities_summary || requestData.travel_mood}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                  Target Budget &amp; Notes
                </span>
                <p className="text-[#FFFDFE] mt-1 font-mono">
                  {requestData.estimated_budget
                    ? formatINR(requestData.estimated_budget)
                    : "Flexible"}
                </p>
                <p className="text-[#E8CBD8]/75 text-[11px] mt-0.5">
                  {requestData.special_notes || "No special notes."}
                </p>
              </div>
            </section>

            {/* Quotation Breakdown Section */}
            {!quote ? (
              <section className="bento-card-glass p-8 text-center space-y-2">
                <span className="text-[11px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                  {formatCustomQuotationStatusLabel(requestData.status)}
                </span>
                <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                  Your Personalized Quotation Is Being Prepared
                </h2>
                <p className="text-xs text-[#E8CBD8]/80 max-w-xl mx-auto">
                  The Tripora concierge team is finalizing resort rates, private transfers, and guided experiences. Once sent, full itemized pricing and response controls will appear here.
                </p>
              </section>
            ) : (
              <section className="bento-card-glass p-6 sm:p-8 border-[#FF9FC7]/35 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-white/10">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                      QUOTATION {quote.version ? `V${quote.version} • ` : ""}REF{" "}
                      {quote.id.slice(0, 8).toUpperCase()}
                    </span>
                    <h2 className="font-display font-bold text-2xl text-[#FFFDFE] mt-1">
                      {quote.title}
                    </h2>
                    {quote.owner_notes && (
                      <p className="text-xs text-[#E8CBD8]/85 mt-1">{quote.owner_notes}</p>
                    )}
                    {quote.payment_terms && (
                      <p className="text-[11px] font-mono text-[#FFD1E3]/80 mt-1">
                        Payment Terms: {quote.payment_terms}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block">
                      Total Quotation Amount
                    </span>
                    <span className="font-display font-extrabold text-3xl text-[#FFD1E3]">
                      {formatINR(quote.agreed_price)}
                    </span>
                    {quote.per_person_price ? (
                      <span className="text-xs font-mono text-[#FF9FC7] block">
                        {formatINR(quote.per_person_price)} per person
                      </span>
                    ) : null}
                    <span className="text-[11px] font-mono text-[#E8CBD8]/70 block mt-0.5">
                      Valid until {new Date(quote.valid_until).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                {/* Itemized Breakdown */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  {quote.cost_breakdown.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                          {item.category}
                        </span>
                        <span className="text-[#FFFDFE]">{item.label}</span>
                      </div>
                      <span className="font-mono font-semibold text-[#FFD1E3]">
                        {formatINR(item.amount)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-6 text-xs font-mono text-[#E8CBD8]/85 pt-2 border-t border-white/10">
                  <span>Subtotal: {formatINR(quote.subtotal_amount)}</span>
                  {quote.discount_amount > 0 && (
                    <span className="text-[#FF9FC7]">
                      Discount: −{formatINR(quote.discount_amount)}
                    </span>
                  )}
                  <span>
                    Taxes ({quote.tax_rate_percent ?? 5}% GST): {formatINR(quote.tax_amount)}
                  </span>
                  <span className="text-[#FFD1E3] font-semibold">
                    Final Total: {formatINR(quote.agreed_price)}
                  </span>
                </div>

                {/* Inclusions / Exclusions */}
                {(quote.inclusions.length > 0 || quote.exclusions.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/10 text-xs">
                    <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10">
                      <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block mb-2">
                        Inclusions
                      </span>
                      <ul className="space-y-1 text-[#E8CBD8]/90 list-disc list-inside">
                        {quote.inclusions.map((inc, idx) => (
                          <li key={idx}>{inc}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10">
                      <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block mb-2">
                        Exclusions
                      </span>
                      <ul className="space-y-1 text-[#E8CBD8]/75 list-disc list-inside">
                        {quote.exclusions.map((exc, idx) => (
                          <li key={idx}>{exc}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {quote.status === "change_requested" &&
                  (requestData.change_request_message || quote.customer_change_message) && (
                    <div className="p-4 rounded-2xl bg-amber-400/10 border border-amber-300/35 text-xs text-amber-100">
                      <span className="font-mono uppercase text-[10px] block text-amber-200 mb-1">
                        Pending Change Request
                      </span>
                      &ldquo;
                      {requestData.change_request_message || quote.customer_change_message}
                      &rdquo;
                    </div>
                  )}

                {(quote.status === "declined" ||
                  quote.status === "rejected" ||
                  quote.status === "expired") && (
                  <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-400/35 text-xs font-mono text-rose-200">
                    This quotation is {formatCustomQuotationStatusLabel(quote.status)} and cannot proceed to booking.
                  </div>
                )}

                {canRespond && (
                  <div className="pt-3 border-t border-white/10 space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={responding}
                        onClick={() => void handleDecision("accept")}
                        className="btn-tripora-cta !py-2.5 !px-6 !text-xs"
                      >
                        {responding ? "Processing..." : "Accept Quotation →"}
                      </button>
                      <button
                        type="button"
                        disabled={responding}
                        onClick={() => setChangeOpen((prev) => !prev)}
                        className="px-5 py-2.5 rounded-full bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/45 text-xs font-mono text-amber-200"
                      >
                        Request Changes
                      </button>
                      <button
                        type="button"
                        disabled={responding}
                        onClick={() => void handleDecision("decline")}
                        className="px-5 py-2.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-xs font-mono text-rose-200"
                      >
                        Decline Quotation
                      </button>
                    </div>

                    {changeOpen && (
                      <div className="space-y-2.5">
                        <label className="block text-[10px] font-mono uppercase tracking-wider text-amber-200">
                          Message to Owner Regarding Requested Changes
                        </label>
                        <textarea
                          rows={3}
                          value={changeMessage}
                          onChange={(e) => setChangeMessage(e.target.value)}
                          placeholder="Tell us what you'd like adjusted (hotel tier, transfers, itinerary pace, dates)..."
                          className="w-full rounded-xl bg-black/50 border border-amber-300/35 px-4 py-2.5 text-xs text-[#FFFDFE]"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setChangeOpen(false)}
                            className="px-4 py-2 rounded-full bg-white/[0.06] text-xs font-mono text-[#E8CBD8]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={responding}
                            onClick={() => void handleDecision("request_changes")}
                            className="px-5 py-2 rounded-full bg-amber-400/25 border border-amber-300/60 text-xs font-mono text-amber-100"
                          >
                            Submit Change Request →
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Day-Wise Itinerary */}
            {(quote?.proposed_itinerary?.length || requestData.itinerary?.days?.length) ? (
              <section className="bento-card-glass p-6 space-y-4">
                <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                  {quote?.proposed_itinerary?.length
                    ? "Owner Proposed Day-Wise Itinerary"
                    : "Requested Day-Wise Outline"}
                </h2>
                <div className="space-y-3">
                  {(quote?.proposed_itinerary?.length
                    ? quote.proposed_itinerary
                    : requestData.itinerary.days
                  ).map((day) => (
                    <ItineraryDayCard
                      key={day.day}
                      destinationId={requestData.destination_id}
                      destinationName={requestData.destination_name}
                      day={day}
                      compact
                    />
                  ))}
                </div>
              </section>
            ) : null}

            {/* Unified Checkout on Accepted Quote (kept visible while payment completes) */}
            {(canBook || savedBooking) && (showCheckout || savedBooking) && quote && quotationPricing && (
              <section ref={checkoutRef} className="pt-4 border-t border-white/15 space-y-6">
                <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFFDFE]">
                  Confirm Reservation: {quote.title}
                </h2>
                {savedBooking && (
                  <div ref={paymentSectionRef}>
                    <CashfreePaymentPanel
                      booking={savedBooking}
                      accessToken={savedAccessToken}
                      initialPaymentPlan={selectedPaymentPlan}
                      onBookingUpdated={setSavedBooking}
                      showDossierLink
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  <div className="lg:col-span-8 space-y-6">
                    <div className="bento-card-glass p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[#E8CBD8] mb-1.5">
                          Departure Date
                        </label>
                        <input
                          type="date"
                          value={checkoutDepartureDate}
                          onChange={(e) => setCheckoutDepartureDate(e.target.value)}
                          className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-2.5 text-sm text-[#FFFDFE] font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[#E8CBD8] mb-1.5">
                          Return Date
                        </label>
                        <input
                          type="date"
                          min={checkoutDepartureDate}
                          value={checkoutReturnDate}
                          onChange={(e) => setCheckoutReturnDate(e.target.value)}
                          className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-2.5 text-sm text-[#FFFDFE] font-mono"
                        />
                      </div>
                    </div>

                    {quote.optional_addons.length > 0 && (
                      <div className="bento-card-glass p-6 space-y-4">
                        <h3 className="font-display font-bold text-lg text-[#FFFDFE]">
                          Optional Concierge Add-Ons
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {quote.optional_addons.map((addon) => {
                            const active = selectedAddonIds.includes(addon.id);
                            return (
                              <button
                                key={addon.id}
                                type="button"
                                onClick={() =>
                                  setSelectedAddonIds((prev) =>
                                    prev.includes(addon.id)
                                      ? prev.filter((x) => x !== addon.id)
                                      : [...prev, addon.id]
                                  )
                                }
                                className={`p-4 rounded-2xl border text-left transition-all ${
                                  active
                                    ? "bg-[#FF9FC7]/20 border-[#FF9FC7]"
                                    : "bg-white/[0.04] border-white/15 hover:bg-white/[0.08]"
                                }`}
                              >
                                <div className="flex justify-between gap-2">
                                  <span className="font-semibold text-sm text-[#FFFDFE]">
                                    {addon.name}
                                  </span>
                                  <span className="font-mono text-xs text-[#FFD1E3]">
                                    +{formatINR(addon.price)}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#E8CBD8]/80 mt-1">
                                  {addon.description}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <TravellerDetailsForm
                      value={form}
                      onChange={setForm}
                      maxTravellers={12}
                      fieldErrors={fieldErrors}
                    />

                    {bookingError && (
                      <div className="p-4 rounded-2xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3] flex flex-wrap items-center justify-between gap-3">
                        <span>{bookingError}</span>
                        {duplicateBookingId && (
                          <Link
                            href={`/bookings/${encodeURIComponent(duplicateBookingId)}/checkout`}
                            className="btn-tripora-cta !py-2 !px-4 !text-xs whitespace-nowrap"
                          >
                            Resume &amp; Pay Existing Booking →
                          </Link>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-4">
                    <BookingSummaryCard
                      destinationName={requestData.destination_name}
                      tripTitle={quote.title}
                      bookingTypeLabel="CUSTOM TRIP QUOTATION BOOKING"
                      departureDate={checkoutDepartureDate}
                      returnDate={checkoutReturnDate}
                      travellerCount={form.travellerCount}
                      selectedAddons={quotationPricing.selectedAddons}
                      priceSnapshot={quotationPricing.priceSnapshot}
                      paymentPlan={selectedPaymentPlan}
                      onPaymentPlanChange={savedBooking ? undefined : setSelectedPaymentPlan}
                      ctaLabel={
                        savedBooking
                          ? `Proceed to Payment (${formatINR(savedBooking.amount_payable_now ?? savedBooking.total_amount)}) →`
                          : "Save Booking & Proceed to Payment →"
                      }
                      submitting={submittingBooking}
                      errorMessage={bookingError}
                      duplicateBookingHref={
                        duplicateBookingId
                          ? `/bookings/${encodeURIComponent(duplicateBookingId)}/checkout`
                          : null
                      }
                      onSubmit={() => {
                        if (savedBooking) {
                          const tq = savedAccessToken
                            ? `?token=${encodeURIComponent(savedAccessToken)}`
                            : "";
                          router.push(`/bookings/${encodeURIComponent(savedBooking.id)}/checkout${tq}`);
                          return;
                        }
                        void handleCompleteBooking();
                      }}
                    />
                  </div>
                </div>
              </section>
            )}

            {/* Audit History Timeline */}
            {requestData.events && requestData.events.length > 0 && (
              <section className="bento-card-glass p-6 space-y-3">
                <h3 className="font-display font-bold text-lg text-[#FFFDFE]">
                  Quotation Activity Timeline
                </h3>
                <div className="space-y-2.5 text-xs">
                  {requestData.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-white/[0.03] border border-white/10"
                    >
                      <div>
                        <span className="text-[10px] font-mono uppercase text-[#FF9FC7] mr-2">
                          {ev.actor_type}
                        </span>
                        <span className="text-[#FFFDFE]">{ev.summary}</span>
                      </div>
                      <span className="text-[10px] font-mono text-[#E8CBD8]/65">
                        {new Date(ev.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
