"use client";

import React, { Suspense, use, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { calculatePackagePriceSnapshot } from "@/lib/booking-pricing";
import {
  scrollToTravellerDetailsForm,
  verifySavedBookingAndBuildCheckoutUrl,
} from "@/lib/booking-checkout-client";
import { formatINR, type BookingRecord, type PaymentPlan, type TravelPackage } from "@/lib/booking-types";
import BookingHeader from "../../components/BookingHeader";
import BookingSummaryCard from "../../components/BookingSummaryCard";
import ItineraryDayCard from "../../components/ItineraryDayCard";
import CashfreePaymentPanel from "../../components/CashfreePaymentPanel";
import TravellerDetailsForm, { type TravellerFormState } from "../../components/TravellerDetailsForm";

function makeIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pkg_${crypto.randomUUID()}`;
  }
  return `pkg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function PackageDetailContent({ slug }: { slug: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const wantsPreview = searchParams.get("preview") === "1";
  const paymentSectionRef = useRef<HTMLDivElement | null>(null);

  const [pkg, setPkg] = useState<TravelPackage | null>(null);
  const [isOwnerPreview, setIsOwnerPreview] = useState(false);
  const [activeImageUrl, setActiveImageUrl] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedDepartureId, setSelectedDepartureId] = useState<string>("");
  const [customReturnDate, setCustomReturnDate] = useState<string>("");
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(makeIdempotencyKey);

  const [form, setForm] = useState<TravellerFormState>({
    fullName: "",
    email: "",
    phone: "",
    travellerCount: 2,
    additionalTravellers: [""],
    bookingNotes: "",
  });

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicateBookingId, setDuplicateBookingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedPaymentPlan, setSelectedPaymentPlan] = useState<PaymentPlan>("full");
  const [savedBooking, setSavedBooking] = useState<BookingRecord | null>(null);
  const [savedAccessToken, setSavedAccessToken] = useState<string>("");

  useEffect(() => {
    let active = true;
    const loadPackage = async () => {
      try {
        const res = await fetch(
          `/api/packages/${encodeURIComponent(slug)}${wantsPreview ? "?preview=1" : ""}`,
          {
            cache: "no-store",
          }
        );
        const json = await res.json();
        if (!res.ok || !json.pkg) {
          throw new Error(json.error || "Travel package not found.");
        }
        if (active) {
          const loadedPkg = json.pkg as TravelPackage;
          setPkg(loadedPkg);
          setIsOwnerPreview(Boolean(json.isPreview));
          setActiveImageUrl(loadedPkg.image_url);
          const firstAvail =
            loadedPkg.departures.find(
              (d) => d.is_available && d.total_slots - d.booked_slots >= 2
            ) || loadedPkg.departures.find((d) => d.is_available);
          if (firstAvail) {
            setSelectedDepartureId(firstAvail.id);
            setCustomReturnDate(firstAvail.return_date);
          } else if (loadedPkg.departures[0]) {
            setSelectedDepartureId(loadedPkg.departures[0].id);
            setCustomReturnDate(loadedPkg.departures[0].return_date);
          }
        }
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : "Unable to load package.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadPackage();
    return () => {
      active = false;
    };
  }, [slug, wantsPreview]);

  const selectedDeparture = useMemo(
    () => pkg?.departures.find((d) => d.id === selectedDepartureId) || null,
    [pkg, selectedDepartureId]
  );

  const remainingSlots = selectedDeparture
    ? Math.max(0, selectedDeparture.total_slots - selectedDeparture.booked_slots)
    : 0;

  const isDepartureUnavailable = Boolean(
    selectedDeparture &&
      (!selectedDeparture.is_available || remainingSlots < form.travellerCount)
  );

  const pricing = useMemo(() => {
    if (!pkg) return null;
    return calculatePackagePriceSnapshot(pkg, form.travellerCount, selectedAddonIds);
  }, [pkg, form.travellerCount, selectedAddonIds]);

  const toggleAddon = (addonId: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(addonId) ? prev.filter((x) => x !== addonId) : [...prev, addonId]
    );
  };

  const validateClientForm = (): boolean => {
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

  const handleSubmitBooking = async () => {
    if (!pkg || !selectedDeparture) return;
    setSubmitError(null);
    setDuplicateBookingId(null);

    if (!validateClientForm()) {
      setSubmitError("Please fix the highlighted fields in the traveller details form.");
      scrollToTravellerDetailsForm();
      return;
    }

    if (!selectedDeparture.is_available) {
      setSubmitError("Selected departure date is unavailable or sold out. Please choose another date.");
      return;
    }

    if (form.travellerCount > remainingSlots) {
      setSubmitError(
        `Only ${remainingSlots} spot(s) remain on ${selectedDeparture.departure_date}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingType: "fixed_package",
          idempotencyKey,
          packageSlug: pkg.slug,
          departureId: selectedDeparture.id,
          customReturnDate,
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
            `/login?redirect=${encodeURIComponent(`/packages/${encodeURIComponent(slug)}`)}`
          );
          return;
        }
        setSubmitError(json.error || "Unable to complete booking.");
        if (typeof json.duplicateBookingId === "string" && json.duplicateBookingId) {
          setDuplicateBookingId(json.duplicateBookingId);
        }
        if (res.status !== 409) {
          // Only rotate idempotency key on non-duplicate errors after fixing inputs
          setIdempotencyKey(makeIdempotencyKey());
        }
        setSubmitting(false);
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
        setSubmitError(verification.error);
        setSubmitting(false);
        return;
      }

      setSavedBooking(created);
      setSavedAccessToken(accessToken);
      router.push(verification.checkoutUrl);
    } catch {
      setSubmitError("Network error while submitting your booking.");
      setSubmitting(false);
    }
  };

  return (
      <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 py-10 space-y-10">
        <div className="flex items-center justify-between">
          <Link
            href="/packages"
            className="text-xs font-mono uppercase tracking-wider text-[#E8CBD8] hover:text-[#FF9FC7]"
          >
            ← All Travel Packages
          </Link>
        </div>

        {loading && (
          <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
            Loading package details &amp; live departure availability...
          </div>
        )}

        {loadError && (
          <div className="bento-card-glass p-8 text-center space-y-4">
            <p className="text-base text-[#FFD1E3]">{loadError}</p>
            <Link href="/packages" className="btn-tripora-cta inline-flex !py-2.5 !px-5 !text-xs">
              Browse Available Packages
            </Link>
          </div>
        )}

        {pkg && pricing && (
          <div className="space-y-6">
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

            {isOwnerPreview && (
              <div className="p-4 rounded-2xl bg-[#FF9FC7]/15 border border-[#FF9FC7]/50 flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-[#FFD1E3]">
                <span>
                  OWNER PREVIEW MODE • Status: {pkg.publish_status.toUpperCase()}
                  {pkg.publish_status !== "published"
                    ? " (Hidden from public customers until published)"
                    : ""}
                </span>
                <Link
                  href={`/owner/packages/${encodeURIComponent(pkg.id)}`}
                  className="underline text-[#FFFDFE]"
                >
                  ← Return to Package Editor
                </Link>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* LEFT 8 COLS: Package Details, Itinerary, Inclusions, Dates & Traveller Form */}
              <div className="lg:col-span-8 space-y-8">
                {/* Hero Package Showcase & Gallery */}
                <section className="bento-card-glass overflow-hidden">
                  <div className="relative h-64 sm:h-80 w-full">
                    <Image
                      src={activeImageUrl || pkg.image_url}
                      alt={pkg.title}
                      fill
                      unoptimized={
                        (activeImageUrl || pkg.image_url).startsWith("/api/media/") ||
                        (activeImageUrl || pkg.image_url).startsWith("http")
                      }
                      priority
                      sizes="(max-width: 1024px) 100vw, 66vw"
                      className="object-cover"
                    />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#09080B] via-[#09080B]/40 to-transparent" />
                  <div className="absolute bottom-5 left-6 right-6 flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] mb-2">
                        {pkg.destination_name} • {pkg.duration_days} Days / {pkg.duration_nights} Nights
                      </span>
                      <h1 className="font-display font-extrabold text-2xl sm:text-4xl text-[#FFFDFE] tracking-tight">
                        {pkg.title}
                      </h1>
                    </div>
                    <div className="bg-[#140D17]/85 backdrop-blur-md border border-[#FF9FC7]/35 rounded-2xl px-4 py-2.5 text-right">
                      <span className="text-[10px] font-mono uppercase text-[#E8CBD8] block">
                        Per Person
                      </span>
                      <span className="font-display font-extrabold text-xl sm:text-2xl text-[#FFD1E3]">
                        {formatINR(pkg.price_per_person)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="p-6 sm:p-7 space-y-4">
                  <p className="text-sm text-[#E8CBD8]/90 leading-relaxed">{pkg.summary}</p>
                  {pkg.gallery_images && pkg.gallery_images.length > 1 && (
                    <div className="flex flex-wrap gap-2.5 pt-2">
                      {pkg.gallery_images.map((gImg, idx) => (
                        <button
                          key={idx}
                          type="button"
                          aria-label={`View gallery photo ${idx + 1} for ${pkg.title}`}
                          onClick={() => setActiveImageUrl(gImg)}
                          className={`relative w-16 h-12 rounded-xl overflow-hidden border transition-all ${
                            (activeImageUrl || pkg.image_url) === gImg
                              ? "border-[#FF9FC7] ring-1 ring-[#FF9FC7]"
                              : "border-white/15 opacity-75 hover:opacity-100"
                          }`}
                        >
                          <Image
                            src={gImg}
                            alt={`${pkg.title} gallery photo ${idx + 1}`}
                            fill
                            sizes="64px"
                            unoptimized={gImg.startsWith("/api/media/") || gImg.startsWith("http")}
                            className="object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {/* Travel Dates Selector */}
              <section className="bento-card-glass p-6 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                      DEPARTURE AVAILABILITY
                    </span>
                    <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                      Select Departure &amp; Return Dates
                    </h2>
                  </div>
                  <span className="text-[11px] font-mono text-[#FFD1E3]">
                    {pkg.duration_days} Days / {pkg.duration_nights} Nights
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {pkg.departures.map((dep) => {
                    const slotsLeft = Math.max(0, dep.total_slots - dep.booked_slots);
                    const isSelected = dep.id === selectedDepartureId;
                    return (
                      <button
                        key={dep.id}
                        type="button"
                        onClick={() => {
                          setSelectedDepartureId(dep.id);
                          setCustomReturnDate(dep.return_date);
                          setSubmitError(null);
                        }}
                        className={`p-4 rounded-2xl border text-left transition-all ${
                          isSelected
                            ? "bg-[#FF9FC7]/20 border-[#FF9FC7] shadow-[0_0_20px_rgba(255,159,199,0.2)]"
                            : dep.is_available
                              ? "bg-white/[0.04] hover:bg-white/[0.08] border-white/15"
                              : "bg-white/[0.02] border-white/10 opacity-65"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-semibold text-[#FFFDFE]">
                            {dep.departure_date}
                          </span>
                          <span
                            className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full ${
                              dep.is_available
                                ? "bg-[#FF9FC7]/20 text-[#FFD1E3] border border-[#FF9FC7]/40"
                                : "bg-red-500/20 text-red-200 border border-red-400/40"
                            }`}
                          >
                            {dep.is_available ? `${slotsLeft} spots left` : "Sold Out"}
                          </span>
                        </div>
                        <span className="text-xs font-mono text-[#E8CBD8]/75 mt-1 block">
                          Package Return: {dep.return_date}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedDeparture && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
                    <div>
                      <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
                        Selected Departure Date
                      </label>
                      <input
                        type="date"
                        value={selectedDeparture.departure_date}
                        readOnly
                        className="w-full rounded-xl bg-black/40 border border-white/15 px-3.5 py-2.5 text-sm text-[#FFFDFE]/80 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
                        Preferred Return Date (Optional Extension)
                      </label>
                      <input
                        type="date"
                        min={selectedDeparture.return_date}
                        value={customReturnDate || selectedDeparture.return_date}
                        onChange={(e) => setCustomReturnDate(e.target.value)}
                        className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE] font-mono focus:outline-none focus:border-[#FF9FC7]"
                      />
                    </div>
                  </div>
                )}
              </section>

              {/* Package Itinerary */}
              <section className="bento-card-glass p-6 sm:p-7 space-y-4">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                    DAY-BY-DAY PLAN
                  </span>
                  <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                    Package Itinerary
                  </h2>
                </div>
                <div className="space-y-3">
                  {pkg.itinerary.map((day) => (
                    <ItineraryDayCard
                      key={day.day}
                      destinationId={pkg.destination_id}
                      destinationName={pkg.destination_name}
                      day={day}
                    />
                  ))}
                </div>
              </section>

              {/* Included & Excluded Services */}
              <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="bento-card-glass p-6 space-y-3">
                  <h3 className="font-display font-bold text-lg text-[#FFD1E3]">
                    Included Services
                  </h3>
                  <ul className="space-y-2 text-xs text-[#FFFDFE]/90">
                    {pkg.inclusions.map((item, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <span className="text-[#FF9FC7] font-bold">✓</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bento-card-glass p-6 space-y-3">
                  <h3 className="font-display font-bold text-lg text-[#E8CBD8]">
                    Excluded Services
                  </h3>
                  <ul className="space-y-2 text-xs text-[#E8CBD8]/80">
                    {pkg.exclusions.map((item, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <span className="text-[#FF6FAE]">✕</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              {/* Accommodation, Transport & Cancellation Policy */}
              {(pkg.accommodation_details ||
                pkg.transportation_details ||
                pkg.cancellation_policy) && (
                <section className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  {pkg.accommodation_details && (
                    <div className="bento-card-glass p-5 space-y-1.5">
                      <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                        Accommodation
                      </span>
                      <p className="text-[#E8CBD8]/90 leading-relaxed">
                        {pkg.accommodation_details}
                      </p>
                    </div>
                  )}
                  {pkg.transportation_details && (
                    <div className="bento-card-glass p-5 space-y-1.5">
                      <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                        Transportation
                      </span>
                      <p className="text-[#E8CBD8]/90 leading-relaxed">
                        {pkg.transportation_details}
                      </p>
                    </div>
                  )}
                  {pkg.cancellation_policy && (
                    <div className="bento-card-glass p-5 space-y-1.5">
                      <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                        Cancellation Policy
                      </span>
                      <p className="text-[#E8CBD8]/90 leading-relaxed">
                        {pkg.cancellation_policy}
                      </p>
                    </div>
                  )}
                </section>
              )}

              {/* Optional Add-On Services */}
              {pkg.optional_addons.length > 0 && (
                <section className="bento-card-glass p-6 sm:p-7 space-y-4">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                      CURATED UPGRADES
                    </span>
                    <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                      Optional Services (Add-Ons)
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {pkg.optional_addons.map((addon) => {
                      const active = selectedAddonIds.includes(addon.id);
                      return (
                        <button
                          key={addon.id}
                          type="button"
                          onClick={() => toggleAddon(addon.id)}
                          className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 ${
                            active
                              ? "bg-[#FF9FC7]/20 border-[#FF9FC7]"
                              : "bg-white/[0.04] hover:bg-white/[0.08] border-white/15"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-sm text-[#FFFDFE]">
                              {addon.name}
                            </span>
                            <span className="text-xs font-mono text-[#FFD1E3] whitespace-nowrap">
                              +{formatINR(addon.price)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#E8CBD8]/80">{addon.description}</p>
                          <span className="text-[10px] font-mono uppercase text-[#FF9FC7]">
                            {active ? "✓ Added to booking" : "+ Click to add"} ({addon.pricingMode === "per_person" ? "Per Person" : "Flat Per Booking"})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Traveller Details Form */}
              <TravellerDetailsForm
                value={form}
                onChange={setForm}
                maxTravellers={pkg.max_guests_per_booking}
                fieldErrors={fieldErrors}
              />

              {submitError && (
                <div
                  className="p-4 rounded-2xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3] flex flex-wrap items-center justify-between gap-3"
                  role="alert"
                >
                  <span>{submitError}</span>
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

            {/* RIGHT 4 COLS: Live Booking Summary */}
            <div className="lg:col-span-4">
              <BookingSummaryCard
                destinationName={pkg.destination_name}
                tripTitle={pkg.title}
                bookingTypeLabel="FIXED PACKAGE BOOKING"
                departureDate={selectedDeparture?.departure_date || ""}
                returnDate={customReturnDate || selectedDeparture?.return_date}
                travellerCount={form.travellerCount}
                selectedAddons={pricing.selectedAddons}
                priceSnapshot={pricing.priceSnapshot}
                paymentPlan={selectedPaymentPlan}
                onPaymentPlanChange={savedBooking ? undefined : setSelectedPaymentPlan}
                ctaLabel={
                  savedBooking
                    ? `Proceed to Payment (${formatINR(savedBooking.amount_payable_now ?? savedBooking.total_amount)}) →`
                    : "Complete Booking & Proceed to Payment →"
                }
                submitting={submitting}
                errorMessage={submitError}
                duplicateBookingHref={
                  duplicateBookingId
                    ? `/bookings/${encodeURIComponent(duplicateBookingId)}/checkout`
                    : null
                }
                disabled={
                  !savedBooking &&
                  (pkg.publish_status !== "published" ||
                    isDepartureUnavailable ||
                    !selectedDeparture)
                }
                disabledReason={
                  pkg.publish_status !== "published"
                    ? "Preview only — this package is not yet published for customer bookings."
                    : isDepartureUnavailable
                      ? !selectedDeparture?.is_available
                        ? "Selected departure date is unavailable / sold out. Please select an open date."
                        : `Only ${remainingSlots} slot(s) remaining for this date.`
                      : undefined
                }
                onSubmit={() => {
                  if (savedBooking) {
                    const tq = savedAccessToken ? `?token=${encodeURIComponent(savedAccessToken)}` : "";
                    router.push(`/bookings/${encodeURIComponent(savedBooking.id)}/checkout${tq}`);
                    return;
                  }
                  void handleSubmitBooking();
                }}
              />
            </div>
          </div>
          </div>
        )}
      </div>
  );
}

export default function PackageDetailBookingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip selection:bg-[#FF9FC7] selection:text-[#351D32]">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(217,199,242,0.06)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <BookingHeader subtitle="PACKAGE RESERVATION" activeNav="packages" />
      <Suspense
        fallback={
          <div className="max-w-7xl mx-auto px-6 py-16 text-center text-xs font-mono text-[#E8CBD8]">
            Loading package details...
          </div>
        }
      >
        <PackageDetailContent slug={slug} />
      </Suspense>
    </main>
  );
}
