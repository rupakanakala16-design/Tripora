"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
import { INITIAL_DESTINATIONS, resolveDestinationImage } from "@/lib/destinations";
import BookingHeader from "../components/BookingHeader";
import BookingSummaryCard from "../components/BookingSummaryCard";
import ItineraryDayCard from "../components/ItineraryDayCard";
import CashfreePaymentPanel from "../components/CashfreePaymentPanel";
import TravellerDetailsForm, { type TravellerFormState } from "../components/TravellerDetailsForm";

function defaultDateOffset(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function diffDaysInclusive(start: string, end: string): number {
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 4;
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, Math.min(30, diff));
}

function makeQuoteBookingIdempotencyKey(quotationId: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  return `quote_${quotationId}_${rand}`;
}

function getStatusPillClasses(status: string): string {
  switch (status) {
    case "accepted":
    case "booked":
      return "bg-emerald-500/15 border-emerald-400/40 text-emerald-200";
    case "sent":
    case "quoted":
    case "owner_approved":
      return "bg-[#FF9FC7]/15 border-[#FF9FC7]/50 text-[#FFD1E3]";
    case "change_requested":
      return "bg-amber-400/15 border-amber-300/45 text-amber-200";
    case "declined":
    case "rejected":
    case "expired":
    case "cancelled":
      return "bg-rose-500/15 border-rose-400/40 text-rose-200";
    case "under_review":
      return "bg-purple-400/15 border-purple-300/40 text-purple-200";
    default:
      return "bg-white/[0.06] border-white/15 text-[#FFD1E3]";
  }
}

const ACCOMMODATION_OPTIONS = [
  "Boutique Heritage Stay",
  "Luxury 5-Star Sanctuary",
  "Private Design Villa",
  "Curated 4-Star Comfort",
  "Luxury Desert / Mountain Camp",
];

const TRANSPORT_OPTIONS = [
  "Private Chauffeur SUV",
  "Scenic Rail + Private Transfers",
  "Domestic Flight + Private SUV",
  "Executive Van for Group",
];

function CustomTripsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const checkoutRef = useRef<HTMLDivElement | null>(null);
  const paymentSectionRef = useRef<HTMLDivElement | null>(null);

  const [requests, setRequests] = useState<CustomTripRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [submittedConfirmation, setSubmittedConfirmation] = useState<CustomTripRequest | null>(null);

  // New Custom Trip Request submission state
  const [destinationId, setDestinationId] = useState<string>(
    searchParams.get("destinationId") || INITIAL_DESTINATIONS[0].id
  );
  const [contactName, setContactName] = useState<string>("");
  const [contactEmail, setContactEmail] = useState<string>("");
  const [contactPhone, setContactPhone] = useState<string>("");
  const [travelMood, setTravelMood] = useState<string>(searchParams.get("mood") || "");
  const [startDate, setStartDate] = useState<string>(() => defaultDateOffset(20));
  const [endDate, setEndDate] = useState<string>(() => defaultDateOffset(24));
  const [daysCount, setDaysCount] = useState<number>(5);
  const [travelersCount, setTravelersCount] = useState<number>(2);
  const [accommodationPreference, setAccommodationPreference] = useState<string>(
    ACCOMMODATION_OPTIONS[0]
  );
  const [transportPreference, setTransportPreference] = useState<string>(TRANSPORT_OPTIONS[0]);
  const [activitiesSummary, setActivitiesSummary] = useState<string>("");
  const [estimatedBudget, setEstimatedBudget] = useState<string>("");
  const [specialNotes, setSpecialNotes] = useState<string>("");
  const [submittingRequest, setSubmittingRequest] = useState(false);

  // Quotation response controls
  const [expandedItineraryId, setExpandedItineraryId] = useState<string | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [changeRequestOpenId, setChangeRequestOpenId] = useState<string | null>(null);
  const [changeMessageText, setChangeMessageText] = useState<string>("");

  // Active Custom Quotation Booking Checkout State
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [checkoutDepartureDate, setCheckoutDepartureDate] = useState<string>("");
  const [checkoutReturnDate, setCheckoutReturnDate] = useState<string>("");
  const [idempotencyKey, setIdempotencyKey] = useState<string>("");
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [duplicateBookingId, setDuplicateBookingId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [selectedPaymentPlan, setSelectedPaymentPlan] = useState<PaymentPlan>("full");
  const [savedCustomBooking, setSavedCustomBooking] = useState<BookingRecord | null>(null);
  const [savedCustomToken, setSavedCustomToken] = useState<string>("");

  const [form, setForm] = useState<TravellerFormState>({
    fullName: "",
    email: "",
    phone: "",
    travellerCount: 2,
    additionalTravellers: [""],
    bookingNotes: "",
  });

  const paramRequestId = searchParams.get("requestId");

  const applyCheckoutSetup = (matched: CustomTripRequest) => {
    if (!matched.quotation || matched.quotation.status !== "accepted" || matched.status === "booked") {
      return;
    }
    setActiveRequestId(matched.id);
    setSelectedAddonIds([]);
    setBookingError(null);
    setFieldErrors({});
    setCheckoutDepartureDate(matched.preferred_start_date);
    setCheckoutReturnDate(matched.preferred_end_date);
    setIdempotencyKey(makeQuoteBookingIdempotencyKey(matched.quotation.id));

    const safeCount = Math.max(1, matched.travelers_count || 2);
    setForm((prev) => ({
      fullName: prev.fullName || matched.contact_name || "",
      email: prev.email || matched.contact_email || "",
      phone: prev.phone || matched.contact_phone || "",
      travellerCount: safeCount,
      additionalTravellers: Array.from({ length: Math.max(0, safeCount - 1) }).map(
        (_, i) => prev.additionalTravellers[i] || ""
      ),
      bookingNotes: prev.bookingNotes,
    }));
  };

  const reloadRequests = async () => {
    try {
      const res = await fetch("/api/custom-trips", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to load custom trip requests");
      const list = (Array.isArray(json.requests) ? json.requests : []) as CustomTripRequest[];
      setRequests(list);
      return list;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load custom trips.");
      return [];
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const res = await fetch("/api/custom-trips", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load custom trip requests");
        if (!active) return;
        const list = (Array.isArray(json.requests) ? json.requests : []) as CustomTripRequest[];
        setRequests(list);

        if (paramRequestId) {
          const matched = list.find((r) => r.id === paramRequestId);
          if (matched && matched.quotation?.status === "accepted" && matched.status !== "booked") {
            setActiveRequestId(matched.id);
            setCheckoutDepartureDate(matched.preferred_start_date);
            setCheckoutReturnDate(matched.preferred_end_date);
            setIdempotencyKey(makeQuoteBookingIdempotencyKey(matched.quotation.id));
            const safeCount = Math.max(1, matched.travelers_count || 2);
            setForm((prev) => ({
              fullName: prev.fullName || matched.contact_name || "",
              email: prev.email || matched.contact_email || "",
              phone: prev.phone || matched.contact_phone || "",
              travellerCount: safeCount,
              additionalTravellers: Array.from({ length: Math.max(0, safeCount - 1) }).map(
                (_, i) => prev.additionalTravellers[i] || ""
              ),
              bookingNotes: prev.bookingNotes,
            }));
          }
        }
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load custom trips.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [paramRequestId]);

  const activeRequest = useMemo(
    () => requests.find((r) => r.id === activeRequestId) || null,
    [requests, activeRequestId]
  );

  const quotationPricing = useMemo(() => {
    if (!activeRequest?.quotation) return null;
    return calculateQuotationPriceSnapshot(
      activeRequest.quotation,
      form.travellerCount,
      selectedAddonIds
    );
  }, [activeRequest, form.travellerCount, selectedAddonIds]);

  const handleSubmitCustomRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (contactName.trim().length < 2) {
      setErrorMsg("Please enter your full name so our concierge team can address your quotation.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contactEmail.trim())) {
      setErrorMsg("Please enter a valid contact email address.");
      return;
    }
    if (contactPhone.replace(/[^0-9]/g, "").length < 8) {
      setErrorMsg("Please enter a valid contact phone number (at least 8 digits).");
      return;
    }

    setSubmittingRequest(true);
    try {
      const res = await fetch("/api/custom-trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinationId,
          tripId: searchParams.get("tripId") || undefined,
          contactName: contactName.trim(),
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim(),
          travelMood: travelMood.trim() || "Bespoke Private Exploration",
          preferredStartDate: startDate,
          preferredEndDate: endDate,
          daysCount,
          travelersCount,
          accommodationPreference,
          transportPreference,
          activitiesSummary: activitiesSummary.trim(),
          estimatedBudget: estimatedBudget.trim() ? Number(estimatedBudget) : null,
          specialNotes: specialNotes.trim(),
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Could not submit custom trip request.");
        return;
      }

      const created = json.request as CustomTripRequest;
      setSubmittedConfirmation(created);
      setSpecialNotes("");
      setActivitiesSummary("");
      setEstimatedBudget("");
      setStatusMsg(
        `Request ${created.request_reference || created.id.slice(0, 8).toUpperCase()} submitted. Our concierge will prepare your personalized quotation.`
      );
      await reloadRequests();
    } catch {
      setErrorMsg("Network error submitting custom trip request.");
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleCustomerDecision = async (
    req: CustomTripRequest,
    decision: "accept" | "request_changes" | "decline",
    changeMessage?: string
  ) => {
    if (!req.quotation) return;
    if (decision === "request_changes" && (!changeMessage || changeMessage.trim().length < 5)) {
      setErrorMsg("Please include a short note describing the changes you would like (minimum 5 characters).");
      return;
    }

    setRespondingId(req.id);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await fetch(`/api/custom-trips/${encodeURIComponent(req.id)}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quotationId: req.quotation.id,
          decision,
          changeMessage,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Could not submit quotation response.");
        return;
      }

      setChangeRequestOpenId(null);
      setChangeMessageText("");

      if (decision === "accept") {
        setStatusMsg("Quotation accepted. Complete your traveller details below to confirm your reservation.");
        const updatedReq = json.request as CustomTripRequest;
        await reloadRequests();
        applyCheckoutSetup(updatedReq);
        setTimeout(() => {
          checkoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 120);
      } else if (decision === "request_changes") {
        setStatusMsg("Change request sent to the Tripora owner concierge team.");
        await reloadRequests();
      } else {
        setStatusMsg("Quotation declined. You can submit a fresh custom trip request anytime.");
        if (activeRequestId === req.id) setActiveRequestId(null);
        await reloadRequests();
      }
    } catch {
      setErrorMsg("Network error processing your quotation response.");
    } finally {
      setRespondingId(null);
    }
  };

  const validateCheckout = (): boolean => {
    const errors: Record<string, string> = {};
    if (form.fullName.trim().length < 2) {
      errors.fullName = "Please enter the primary traveller's full name.";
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

  const handleCompleteCustomBooking = async () => {
    if (!activeRequest?.quotation) return;
    setBookingError(null);
    setDuplicateBookingId(null);

    if (!validateCheckout()) {
      setBookingError("Please fix the highlighted fields in the traveller details form.");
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
          customRequestId: activeRequest.id,
          quotationId: activeRequest.quotation.id,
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
          router.push("/login?redirect=%2Fcustom-trips");
          return;
        }
        setBookingError(json.error || "Unable to complete custom trip booking.");
        if (typeof json.duplicateBookingId === "string" && json.duplicateBookingId) {
          setDuplicateBookingId(json.duplicateBookingId);
        }
        if (res.status !== 409) {
          setIdempotencyKey(makeQuoteBookingIdempotencyKey(activeRequest.quotation.id));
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

      setSavedCustomBooking(created);
      setSavedCustomToken(accessToken);
      router.push(verification.checkoutUrl);
    } catch {
      setBookingError("Network error completing your custom trip booking.");
      setSubmittingBooking(false);
    }
  };

  return (
    <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 py-12 space-y-12">
      {/* Header Intro */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <div className="editorial-badge mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE]" />
            <span>BESPOKE TRIP QUOTATIONS</span>
          </div>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl text-[#FFFDFE] tracking-tight">
            Custom Itineraries &amp; Owner Quotes
          </h1>
          <p className="text-sm sm:text-base text-[#E8CBD8]/80 max-w-2xl mt-3 font-light leading-relaxed">
            Share your bespoke travel vision, review itemized owner quotations in INR (₹), request tailored revisions or accept directly to proceed into reservation.
          </p>
        </div>

        <Link
          href="/packages"
          className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-[#FFD1E3]/25 text-xs font-mono uppercase tracking-wider text-[#FFD1E3] self-start lg:self-auto"
        >
          Browse Fixed Packages →
        </Link>
      </section>

      {statusMsg && (
        <div
          className="p-4 rounded-2xl bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-xs font-mono text-[#FFD1E3]"
          role="status"
        >
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div
          className="p-4 rounded-2xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3]"
          role="alert"
        >
          {errorMsg}
        </div>
      )}

      {/* Prominent Request-Submitted Confirmation Screen */}
      {submittedConfirmation && (
        <section
          data-testid="request-confirmation-card"
          className="bento-card-glass p-6 sm:p-8 border-[#FF9FC7]/50 bg-[#1f1021]/90 space-y-4"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-300 block">
                ✓ CUSTOM TRIP REQUEST CONFIRMED
              </span>
              <h2 className="font-display font-bold text-2xl text-[#FFFDFE] mt-1">
                Reference: {submittedConfirmation.request_reference || submittedConfirmation.id.slice(0, 8).toUpperCase()}
              </h2>
              <p className="text-xs text-[#E8CBD8]/85 mt-1">
                {submittedConfirmation.title} • {submittedConfirmation.preferred_start_date} →{" "}
                {submittedConfirmation.preferred_end_date} ({submittedConfirmation.days_count || 4} days,{" "}
                {submittedConfirmation.travelers_count} travellers)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={`/custom-trips/${encodeURIComponent(submittedConfirmation.id)}`}
                className="btn-tripora-cta !py-2.5 !px-5 !text-xs"
              >
                Open Quotation Tracker →
              </Link>
              <button
                type="button"
                onClick={() => setSubmittedConfirmation(null)}
                className="px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/15 text-xs font-mono text-[#E8CBD8]"
              >
                Dismiss
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono pt-3 border-t border-white/10">
            <div>
              <span className="text-[10px] text-[#E8CBD8]/60 block">CONTACT</span>
              <span className="text-[#FFFDFE]">{submittedConfirmation.contact_name || "Guest"}</span>
            </div>
            <div>
              <span className="text-[10px] text-[#E8CBD8]/60 block">ACCOMMODATION</span>
              <span className="text-[#FFFDFE]">
                {submittedConfirmation.accommodation_preference || "Concierge Curated"}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-[#E8CBD8]/60 block">TRANSPORT</span>
              <span className="text-[#FFFDFE]">
                {submittedConfirmation.transport_preference || "Private Transfers"}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-[#E8CBD8]/60 block">STATUS</span>
              <span className="text-[#FFD1E3]">
                {formatCustomQuotationStatusLabel(submittedConfirmation.status)}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Custom Requests & Quotations List */}
      <section className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-2xl text-[#FFFDFE]">
            Your Custom Trip Requests &amp; Quotations ({requests.length})
          </h2>
        </div>

        {loading ? (
          <div className="bento-card-glass p-10 text-center text-xs font-mono text-[#E8CBD8]">
            Loading custom trip requests and quotations...
          </div>
        ) : (
          <div className="space-y-6">
            {requests.map((req) => {
              const quote = req.quotation;
              const isItineraryOpen = expandedItineraryId === req.id;
              const isQuoteExpired = quote ? quote.status === "expired" : false;
              const canRespond = Boolean(
                quote &&
                  !isQuoteExpired &&
                  (quote.status === "sent" ||
                    quote.status === "owner_approved")
              );
              const canBook = Boolean(
                quote &&
                  quote.status === "accepted" &&
                  req.status !== "booked"
              );

              return (
                <article
                  key={req.id}
                  data-testid={`custom-request-${req.id}`}
                  className="bento-card-glass p-6 sm:p-7 space-y-5"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="relative w-16 h-16 rounded-2xl overflow-hidden border border-white/15 flex-shrink-0">
                        <Image
                          src={resolveDestinationImage(req.destination_id, req.destination_image)}
                          alt={req.destination_name}
                          fill
                          sizes="72px"
                          className="object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                            {req.destination_name}
                          </span>
                          {req.request_reference && (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/10 text-[#E8CBD8]">
                              {req.request_reference}
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-mono px-2.5 py-0.5 rounded-full border uppercase ${getStatusPillClasses(
                              req.status
                            )}`}
                          >
                            {formatCustomQuotationStatusLabel(req.status)}
                          </span>
                        </div>
                        <h3 className="font-display font-bold text-xl sm:text-2xl text-[#FFFDFE] mt-0.5">
                          {req.title}
                        </h3>
                        <p className="text-xs font-mono text-[#E8CBD8]/75 mt-1">
                          {req.preferred_start_date} → {req.preferred_end_date} ({req.days_count || 4}d) •{" "}
                          {req.travelers_count} Travellers • {req.accommodation_preference || req.travel_mood}
                          {req.estimated_budget ? ` • Budget: ${formatINR(req.estimated_budget)}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
                      <button
                        type="button"
                        onClick={() => setExpandedItineraryId(isItineraryOpen ? null : req.id)}
                        className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase tracking-wider text-[#FFFDFE]"
                      >
                        {isItineraryOpen ? "Hide Itinerary" : "View Itinerary"}
                      </button>
                      <Link
                        href={`/custom-trips/${encodeURIComponent(req.id)}`}
                        className="px-4 py-2 rounded-full bg-[#FF9FC7]/15 hover:bg-[#FF9FC7]/25 border border-[#FF9FC7]/40 text-xs font-mono uppercase tracking-wider text-[#FFD1E3]"
                      >
                        Open Quote Details →
                      </Link>
                    </div>
                  </div>

                  {/* Collapsible Requested / Proposed Itinerary */}
                  {isItineraryOpen && (quote?.proposed_itinerary?.length || req.itinerary?.days?.length) ? (
                    <div className="space-y-3 pt-4 border-t border-white/10">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-[#FF9FC7] block">
                        {quote?.proposed_itinerary?.length
                          ? "Owner Proposed Day-Wise Itinerary"
                          : "Requested Custom Itinerary"}
                      </span>
                      <div className="space-y-2.5">
                        {(quote?.proposed_itinerary?.length ? quote.proposed_itinerary : req.itinerary.days).map(
                          (day) => (
                            <ItineraryDayCard
                              key={day.day}
                              destinationId={req.destination_id}
                              destinationName={req.destination_name}
                              day={day}
                              compact
                            />
                          )
                        )}
                      </div>
                    </div>
                  ) : null}

                  {/* Quotation Area */}
                  {!quote ? (
                    <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-mono uppercase tracking-wider text-[#FFD1E3] block">
                          {req.status === "under_review"
                            ? "Under Owner Review — Preparing Quotation"
                            : "Submitted — Awaiting Owner Quotation"}
                        </span>
                        <p className="text-xs text-[#E8CBD8]/75 mt-1">
                          Our concierge team is reviewing accommodation, transport, and experiences. Direct booking unlocks once you accept an owner quotation.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled
                        className="px-4 py-2 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-mono uppercase text-[#E8CBD8]/50 cursor-not-allowed flex-shrink-0"
                      >
                        Booking Locked Until Quoted
                      </button>
                    </div>
                  ) : (
                    <div className="p-5 rounded-2xl bg-[#140D17]/80 border border-[#FF9FC7]/30 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-white/10">
                        <div>
                          <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                            OWNER QUOTATION {quote.version ? `V${quote.version} • ` : ""}REF{" "}
                            {quote.id.slice(0, 8).toUpperCase()}
                          </span>
                          <h4 className="font-display font-bold text-lg text-[#FFFDFE] mt-0.5">
                            {quote.title}
                          </h4>
                          {quote.owner_notes && (
                            <p className="text-xs text-[#E8CBD8]/80 mt-1">{quote.owner_notes}</p>
                          )}
                          {quote.payment_terms && (
                            <p className="text-[11px] font-mono text-[#FFD1E3]/80 mt-1">
                              Payment Terms: {quote.payment_terms}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/75 block">
                            Agreed Quotation Total
                          </span>
                          <span className="font-display font-extrabold text-2xl text-[#FFD1E3]">
                            {formatINR(quote.agreed_price)}
                          </span>
                          {quote.per_person_price ? (
                            <span className="text-[11px] font-mono text-[#FF9FC7] block">
                              {formatINR(quote.per_person_price)} / traveller
                            </span>
                          ) : null}
                          <span className="text-[10px] font-mono text-[#E8CBD8]/65 block mt-0.5">
                            Valid until {new Date(quote.valid_until).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      {/* Itemized Breakdown Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                        {quote.cost_breakdown.map((item, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2"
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

                      {quote.status === "change_requested" && (req.change_request_message || quote.customer_change_message) && (
                        <div className="p-3 rounded-xl bg-amber-400/10 border border-amber-300/30 text-xs text-amber-100">
                          <span className="font-mono uppercase text-[10px] block text-amber-200 mb-0.5">
                            Your Change Request Submitted
                          </span>
                          &ldquo;{req.change_request_message || quote.customer_change_message}&rdquo;
                        </div>
                      )}

                      {(quote.status === "declined" || quote.status === "rejected" || quote.status === "expired") && (
                        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-400/30 text-xs text-rose-200 font-mono">
                          This quotation is {formatCustomQuotationStatusLabel(quote.status)} and cannot be booked.
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10 text-xs font-mono">
                        <div className="text-[#E8CBD8]/80 space-x-4">
                          <span>Subtotal: {formatINR(quote.subtotal_amount)}</span>
                          {quote.discount_amount > 0 && (
                            <span className="text-[#FF9FC7]">
                              Discount: −{formatINR(quote.discount_amount)}
                            </span>
                          )}
                          <span>
                            Taxes ({quote.tax_rate_percent ?? 5}% GST): {formatINR(quote.tax_amount)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {canRespond && (
                            <>
                              <button
                                type="button"
                                disabled={respondingId === req.id}
                                onClick={() => void handleCustomerDecision(req, "accept")}
                                className="btn-tripora-cta !py-2.5 !px-5 !text-xs"
                              >
                                {respondingId === req.id ? "Processing..." : "Accept Quotation →"}
                              </button>
                              <button
                                type="button"
                                disabled={respondingId === req.id}
                                onClick={() => {
                                  setChangeRequestOpenId(
                                    changeRequestOpenId === req.id ? null : req.id
                                  );
                                  setChangeMessageText("");
                                }}
                                className="px-4 py-2.5 rounded-full bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/40 text-xs font-mono text-amber-200"
                              >
                                Request Changes
                              </button>
                              <button
                                type="button"
                                disabled={respondingId === req.id}
                                onClick={() => void handleCustomerDecision(req, "decline")}
                                className="px-4 py-2.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-xs font-mono text-rose-200"
                              >
                                Decline
                              </button>
                            </>
                          )}

                          {canBook && (
                            <button
                              type="button"
                              onClick={() => {
                                applyCheckoutSetup(req);
                                setTimeout(() => {
                                  checkoutRef.current?.scrollIntoView({
                                    behavior: "smooth",
                                    block: "start",
                                  });
                                }, 100);
                              }}
                              className="btn-tripora-cta !py-2.5 !px-5 !text-xs"
                            >
                              Continue to Booking →
                            </button>
                          )}

                          {req.status === "booked" && (
                            <span className="text-xs font-mono text-emerald-300">
                              ✓ Reservation Confirmed
                            </span>
                          )}
                        </div>
                      </div>

                      {changeRequestOpenId === req.id && (
                        <div className="pt-3 border-t border-white/10 space-y-2.5">
                          <label className="block text-[10px] font-mono uppercase tracking-wider text-amber-200">
                            Describe Requested Adjustments (Hotels, Pace, Experiences, Budget)
                          </label>
                          <textarea
                            rows={2}
                            value={changeMessageText}
                            onChange={(e) => setChangeMessageText(e.target.value)}
                            placeholder="e.g. Prefer switching to a private pool villa on Day 3 and keeping guided tour morning-only."
                            className="w-full rounded-xl bg-black/50 border border-amber-300/35 px-3 py-2 text-xs text-[#FFFDFE]"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setChangeRequestOpenId(null)}
                              className="px-3 py-1.5 rounded-full bg-white/[0.06] text-xs font-mono text-[#E8CBD8]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={respondingId === req.id}
                              onClick={() =>
                                void handleCustomerDecision(req, "request_changes", changeMessageText)
                              }
                              className="px-4 py-1.5 rounded-full bg-amber-400/25 border border-amber-300/60 text-xs font-mono text-amber-100"
                            >
                              Send Change Request →
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Accepted Quotation Booking Checkout Panel */}
      {activeRequest && activeRequest.quotation && quotationPricing && (
        <section id="checkout" ref={checkoutRef} className="pt-4 border-t border-white/15 space-y-6">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
              ACCEPTED QUOTATION CHECKOUT • REF {activeRequest.quotation.id.slice(0, 8).toUpperCase()}
            </span>
            <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFFDFE] mt-1">
              Complete Booking: {activeRequest.quotation.title}
            </h2>
          </div>

          {savedCustomBooking && (
            <div ref={paymentSectionRef}>
              <CashfreePaymentPanel
                booking={savedCustomBooking}
                accessToken={savedCustomToken}
                initialPaymentPlan={selectedPaymentPlan}
                onBookingUpdated={setSavedCustomBooking}
                showDossierLink
              />
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-6">
              <div className="bento-card-glass p-6 space-y-4">
                <h3 className="font-display font-bold text-lg text-[#FFFDFE]">
                  Confirm Travel Dates
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              </div>

              {activeRequest.quotation.optional_addons.length > 0 && (
                <div className="bento-card-glass p-6 space-y-4">
                  <h3 className="font-display font-bold text-lg text-[#FFFDFE]">
                    Optional Concierge Add-Ons
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeRequest.quotation.optional_addons.map((addon) => {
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
                            <span className="font-semibold text-sm text-[#FFFDFE]">{addon.name}</span>
                            <span className="font-mono text-xs text-[#FFD1E3]">
                              +{formatINR(addon.price)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#E8CBD8]/80 mt-1">{addon.description}</p>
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
                <div
                  className="p-4 rounded-2xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3] flex flex-wrap items-center justify-between gap-3"
                  role="alert"
                >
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
                destinationName={activeRequest.destination_name}
                tripTitle={activeRequest.quotation.title}
                bookingTypeLabel="CUSTOM TRIP QUOTATION BOOKING"
                departureDate={checkoutDepartureDate}
                returnDate={checkoutReturnDate}
                travellerCount={form.travellerCount}
                selectedAddons={quotationPricing.selectedAddons}
                priceSnapshot={quotationPricing.priceSnapshot}
                paymentPlan={selectedPaymentPlan}
                onPaymentPlanChange={savedCustomBooking ? undefined : setSelectedPaymentPlan}
                ctaLabel={
                  savedCustomBooking
                    ? `Proceed to Payment (${formatINR(savedCustomBooking.amount_payable_now ?? savedCustomBooking.total_amount)}) →`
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
                  if (savedCustomBooking) {
                    const tq = savedCustomToken ? `?token=${encodeURIComponent(savedCustomToken)}` : "";
                    router.push(`/bookings/${encodeURIComponent(savedCustomBooking.id)}/checkout${tq}`);
                    return;
                  }
                  void handleCompleteCustomBooking();
                }}
              />
            </div>
          </div>
        </section>
      )}

      {/* Submit a New Custom Trip Request for Owner Quotation */}
      <section className="bento-card-glass p-6 sm:p-8 space-y-6">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
            REQUEST BESPOKE QUOTE
          </span>
          <h2 className="font-display font-bold text-2xl text-[#FFFDFE] mt-1">
            Submit a New Custom Trip Request
          </h2>
          <p className="text-xs text-[#E8CBD8]/80 mt-1">
            Share your contact details, preferred dates, stay &amp; transport preferences, and estimated budget. You&apos;ll receive a unique request reference (`CTQ-...`) immediately.
          </p>
        </div>

        <form onSubmit={handleSubmitCustomRequest} className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Your Full Name *
            </label>
            <input
              type="text"
              required
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="e.g. Ananya Sharma"
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-500"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Contact Email *
            </label>
            <input
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="ananya@example.com"
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-500"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Phone / WhatsApp *
            </label>
            <input
              type="tel"
              required
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+91 9876543210"
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-500"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Destination
            </label>
            <select
              value={destinationId}
              onChange={(e) => setDestinationId(e.target.value)}
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE]"
            >
              {INITIAL_DESTINATIONS.map((d) => (
                <option key={d.id} value={d.id} className="bg-[#1c0f1e]">
                  {d.name} — {d.region}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Preferred Start Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setDaysCount(diffDaysInclusive(e.target.value, endDate));
              }}
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] font-mono"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Preferred Return Date
            </label>
            <input
              type="date"
              min={startDate}
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setDaysCount(diffDaysInclusive(startDate, e.target.value));
              }}
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] font-mono"
            />
          </div>

          <div className="md:col-span-1">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Days
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={daysCount}
              onChange={(e) => setDaysCount(Math.max(1, Math.min(30, Number(e.target.value) || 4)))}
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-3 py-3 text-sm text-[#FFFDFE] font-mono"
            />
          </div>

          <div className="md:col-span-1">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Guests
            </label>
            <input
              type="number"
              min={1}
              max={16}
              value={travelersCount}
              onChange={(e) => setTravelersCount(Math.max(1, Number(e.target.value) || 2))}
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-3 py-3 text-sm text-[#FFFDFE] font-mono"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Accommodation Preference
            </label>
            <select
              value={accommodationPreference}
              onChange={(e) => setAccommodationPreference(e.target.value)}
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE]"
            >
              {ACCOMMODATION_OPTIONS.map((opt) => (
                <option key={opt} value={opt} className="bg-[#1c0f1e]">
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Transport Preference
            </label>
            <select
              value={transportPreference}
              onChange={(e) => setTransportPreference(e.target.value)}
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE]"
            >
              {TRANSPORT_OPTIONS.map((opt) => (
                <option key={opt} value={opt} className="bg-[#1c0f1e]">
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Estimated Budget (INR, Optional)
            </label>
            <input
              type="number"
              min={0}
              value={estimatedBudget}
              onChange={(e) => setEstimatedBudget(e.target.value)}
              placeholder="e.g. 240000"
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] font-mono placeholder-zinc-500"
            />
          </div>

          <div className="md:col-span-6">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Activities &amp; Sightseeing Wishes
            </label>
            <input
              type="text"
              value={activitiesSummary}
              onChange={(e) => setActivitiesSummary(e.target.value)}
              placeholder="Sunrise photography, heritage walking tour, private cultural dinner"
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-500"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Travel Mood / Style
            </label>
            <input
              type="text"
              value={travelMood}
              onChange={(e) => setTravelMood(e.target.value)}
              placeholder="Slow heritage & twilight exploration"
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-500"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
              Special Requirements
            </label>
            <input
              type="text"
              value={specialNotes}
              onChange={(e) => setSpecialNotes(e.target.value)}
              placeholder="Dietary needs, elder-friendly pace, visa assist"
              className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-500"
            />
          </div>

          <div className="md:col-span-12 flex justify-end pt-2">
            <button
              type="submit"
              disabled={submittingRequest}
              className="btn-tripora-cta !py-3.5 !px-8 !text-xs"
            >
              {submittingRequest ? "Submitting Custom Request..." : "Submit Custom Trip Request →"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function CustomTripsPage() {
  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip selection:bg-[#FF9FC7] selection:text-[#351D32]">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(217,199,242,0.06)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <BookingHeader subtitle="CUSTOM TRIP QUOTATIONS" activeNav="custom-trips" />
      <Suspense
        fallback={
          <div className="max-w-7xl mx-auto px-6 py-16 text-center text-xs font-mono text-[#E8CBD8]">
            Loading Custom Trips &amp; Quotations...
          </div>
        }
      >
        <CustomTripsContent />
      </Suspense>
    </main>
  );
}
