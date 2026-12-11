"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  fetchAuthorizedBookingClient,
  verifySavedBookingAndBuildCheckoutUrl,
} from "@/lib/booking-checkout-client";
import {
  calculatePackagePriceSnapshot,
  calculatePaymentAmounts,
  getAdvancePaymentPercent,
} from "@/lib/booking-pricing";
import { downloadBookingReceipt } from "@/lib/booking-receipt";
import { resolveDestinationTheme, resolvePackagePlaceImage } from "@/lib/booking-themes";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentMethodLabel,
  formatPaymentStatusLabel,
  isBookingFullyPaid,
  isBookingPartiallyPaid,
  type BookingRecord,
  type DemoPaymentMethodId,
  type PaymentPlan,
  type TravelPackage,
} from "@/lib/booking-types";
import BookingHeader from "./BookingHeader";
import DemoCheckoutWidget, { type DemoCheckoutSuccessInfo } from "./DemoCheckoutWidget";
import TravellerDetailsForm, { type TravellerFormState } from "./TravellerDetailsForm";

const BOOKING_STEPS = [
  { id: 1, short: "Destination", label: "Choose Your Destination" },
  { id: 2, short: "Trip Plan", label: "Places We Cover" },
  { id: 3, short: "Included", label: "What's Included & Not Included" },
  { id: 4, short: "Price", label: "Price Details" },
  { id: 5, short: "Your Details", label: "Your Details" },
  { id: 6, short: "Review", label: "Review Your Booking" },
  { id: 7, short: "Payment", label: "Payment (Demo)" },
  { id: 8, short: "Confirming", label: "Confirming Your Booking" },
  { id: 9, short: "Confirmed", label: "Booking Confirmed" },
] as const;

const REVIEW_COUNTDOWN_SECONDS = 4;

function makeIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pkg_${crypto.randomUUID()}`;
  }
  return `pkg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function BookNowJourney({ initialSlug }: { initialSlug: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const wantsPreview = searchParams.get("preview") === "1";
  const topAnchorRef = useRef<HTMLDivElement | null>(null);
  const autoTimerRef = useRef<number | null>(null);
  const inFlightBookingRef = useRef(false);

  const [activeSlug, setActiveSlug] = useState(initialSlug);
  const [pkg, setPkg] = useState<TravelPackage | null>(null);
  const [allPackages, setAllPackages] = useState<TravelPackage[]>([]);
  const [isOwnerPreview, setIsOwnerPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Journey state (0-indexed: 0..8 matching Step 1..Step 9)
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [slideDir, setSlideDir] = useState<"next" | "back">("next");

  // Automatic journey progression controls
  const [autoPaused, setAutoPaused] = useState(false);
  const [autoAdvanceNotice, setAutoAdvanceNotice] = useState<string | null>(null);
  const [destinationConfirmed, setDestinationConfirmed] = useState(false);
  const [exploredDayKeys, setExploredDayKeys] = useState<Record<string, boolean>>({});
  const [itineraryReviewed, setItineraryReviewed] = useState(false);
  const [inclusionsReviewed, setInclusionsReviewed] = useState(false);
  const [priceReviewed, setPriceReviewed] = useState(false);
  const [step5DirtyByUser, setStep5DirtyByUser] = useState(false);
  const [notesFocused, setNotesFocused] = useState(false);
  const [reviewSecondsLeft, setReviewSecondsLeft] = useState<number>(REVIEW_COUNTDOWN_SECONDS);

  // User selections preserved across Back / Next
  const [selectedDepartureId, setSelectedDepartureId] = useState<string>("");
  const [customReturnDate, setCustomReturnDate] = useState<string>("");
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [selectedPaymentPlan, setSelectedPaymentPlan] = useState<PaymentPlan>("full");
  const [form, setForm] = useState<TravellerFormState>({
    fullName: "",
    email: "",
    phone: "",
    travellerCount: 2,
    additionalTravellers: [""],
    bookingNotes: "",
  });

  // Booking persistence & payment confirmation state
  const [idempotencyKey, setIdempotencyKey] = useState<string>(makeIdempotencyKey);
  const [savedSignature, setSavedSignature] = useState<string>("");
  const [savedBooking, setSavedBooking] = useState<BookingRecord | null>(null);
  const [savedAccessToken, setSavedAccessToken] = useState<string>("");
  const [creatingBooking, setCreatingBooking] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicateBookingId, setDuplicateBookingId] = useState<string | null>(null);
  const [confirmationError, setConfirmationError] = useState<string | null>(null);
  const [paidPaymentInfo, setPaidPaymentInfo] = useState<{
    orderId: string;
    paymentId: string;
    methodId: DemoPaymentMethodId;
  } | null>(null);

  const clearPendingAutoTimer = useCallback(() => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    setAutoAdvanceNotice(null);
  }, []);

  useEffect(() => {
    return () => {
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
      }
    };
  }, []);

  // Load selected package + catalog for destination switching
  useEffect(() => {
    let active = true;
    const loadPackageAndCatalog = async () => {
      try {
        const [pkgRes, listRes] = await Promise.all([
          fetch(
            `/api/packages/${encodeURIComponent(activeSlug)}${wantsPreview ? "?preview=1" : ""}`,
            { cache: "no-store" }
          ),
          fetch("/api/packages", { cache: "no-store" }).catch(() => null),
        ]);
        const pkgJson = await pkgRes.json().catch(() => null);
        if (!pkgRes.ok || !pkgJson?.pkg) {
          throw new Error(pkgJson?.error || "Travel package not found.");
        }
        if (!active) return;

        const loadedPkg = pkgJson.pkg as TravelPackage;
        setPkg(loadedPkg);
        setIsOwnerPreview(Boolean(pkgJson.isPreview));
        setLoadError(null);

        const firstAvail =
          loadedPkg.departures.find(
            (d) => d.is_available && d.total_slots - d.booked_slots >= 2
          ) ||
          loadedPkg.departures.find((d) => d.is_available) ||
          loadedPkg.departures[0];
        if (firstAvail) {
          setSelectedDepartureId(firstAvail.id);
          setCustomReturnDate(firstAvail.return_date);
        } else {
          setSelectedDepartureId("");
          setCustomReturnDate("");
        }

        if (listRes && listRes.ok) {
          const listJson = await listRes.json().catch(() => null);
          if (active && Array.isArray(listJson?.packages)) {
            setAllPackages(listJson.packages as TravelPackage[]);
          }
        }
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : "Unable to load travel package.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadPackageAndCatalog();
    return () => {
      active = false;
    };
  }, [activeSlug, wantsPreview]);

  const theme = useMemo(
    () =>
      resolveDestinationTheme({
        destinationId: pkg?.destination_id,
        destinationName: pkg?.destination_name,
        destinationRegion: pkg?.destination_region,
        imageUrl: pkg?.image_url,
        galleryImages: pkg?.gallery_images,
      }),
    [pkg]
  );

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

  const advancePercent = getAdvancePaymentPercent();
  const paymentBreakdown = useMemo(() => {
    if (!pricing) return null;
    return calculatePaymentAmounts({
      totalAmount: pricing.priceSnapshot.finalAmount,
      amountPaid: 0,
      requestedPlan: selectedPaymentPlan,
      advancePercent,
    });
  }, [advancePercent, pricing, selectedPaymentPlan]);

  // Validation errors for Step 5 Customer Details
  const customerFieldErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    if (form.fullName.trim().length < 2) {
      errors.fullName = "Please enter the primary traveller's full name (min 2 chars).";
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
    if (!selectedDeparture || isDepartureUnavailable) {
      errors.departure = "Please select an available departure date with enough spots.";
    }
    return errors;
  }, [form, isDepartureUnavailable, selectedDeparture]);

  const isStep5Valid = Object.keys(customerFieldErrors).length === 0;

  // Build deterministic payload signature to prevent duplicate booking creation when moving Back & Next
  const currentPayloadSignature = useMemo(() => {
    if (!pkg || !selectedDeparture) return "";
    return JSON.stringify({
      slug: pkg.slug,
      depId: selectedDeparture.id,
      ret: customReturnDate,
      count: form.travellerCount,
      name: form.fullName.trim(),
      email: form.email.trim().toLowerCase(),
      phone: form.phone.trim(),
      addTravellers: form.additionalTravellers
        .slice(0, Math.max(0, form.travellerCount - 1))
        .map((x) => x.trim()),
      notes: form.bookingNotes.trim(),
      addons: [...selectedAddonIds].sort(),
      plan: selectedPaymentPlan,
    });
  }, [customReturnDate, form, pkg, selectedAddonIds, selectedDeparture, selectedPaymentPlan]);

  const scrollJourneyToTop = useCallback(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    topAnchorRef.current?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "start",
    });
  }, []);

  const goToStep = useCallback(
    (nextIdx: number, direction: "next" | "back") => {
      clearPendingAutoTimer();
      setSlideDir(direction);
      setStepIdx(nextIdx);
      if (direction === "back") {
        // Never yank customer forward immediately after clicking Back
        setAutoPaused(true);
      } else {
        setAutoPaused(false);
        if (nextIdx === 5) {
          setReviewSecondsLeft(REVIEW_COUNTDOWN_SECONDS);
        }
      }
      scrollJourneyToTop();
    },
    [clearPendingAutoTimer, scrollJourneyToTop]
  );

  // Schedule a visual auto-transition after user completes the current step's required action
  const scheduleAutoStepTransition = useCallback(
    (expectedFromIdx: number, targetIdx: number, notice: string, delayMs = 750) => {
      clearPendingAutoTimer();
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setAutoAdvanceNotice(notice);
      autoTimerRef.current = window.setTimeout(() => {
        autoTimerRef.current = null;
        setStepIdx((prev) => {
          if (prev !== expectedFromIdx) return prev;
          setSlideDir("next");
          setAutoPaused(false);
          setAutoAdvanceNotice(null);
          if (targetIdx === 5) {
            setReviewSecondsLeft(REVIEW_COUNTDOWN_SECONDS);
          }
          scrollJourneyToTop();
          return targetIdx;
        });
      }, reduced ? 160 : delayMs);
    },
    [clearPendingAutoTimer, scrollJourneyToTop]
  );

  const handleSwitchPackage = (nextPkg: TravelPackage) => {
    if (nextPkg.slug === activeSlug || savedBooking) return;
    clearPendingAutoTimer();
    setDestinationConfirmed(false);
    setExploredDayKeys({});
    setItineraryReviewed(false);
    setInclusionsReviewed(false);
    setPriceReviewed(false);
    setSelectedAddonIds([]);
    setSubmitError(null);
    setDuplicateBookingId(null);
    setLoading(true);
    setActiveSlug(nextPkg.slug);
    window.history.replaceState(
      null,
      "",
      `/packages/${encodeURIComponent(nextPkg.slug)}${wantsPreview ? "?preview=1" : ""}`
    );
  };

  // Step 1 action handler
  const handleConfirmDestination = () => {
    if (!pkg) return;
    setDestinationConfirmed(true);
    setAutoPaused(false);
    scheduleAutoStepTransition(
      0,
      1,
      `${pkg.destination_name} confirmed ✓ Sliding to Places We Cover...`,
      700
    );
  };

  // Build day-wise places covered + individual location stops strictly from package itinerary
  const coveredPlaces = useMemo(() => {
    if (!pkg) return [];
    if (Array.isArray(pkg.itinerary) && pkg.itinerary.length > 0) {
      const usedDayImages: string[] = [];
      return pkg.itinerary.map((day, idx) => {
        const image = resolvePackagePlaceImage({
          dayImage: day.image,
          galleryImages: pkg.gallery_images,
          packageImage: pkg.image_url,
          index: idx,
          usedImages: usedDayImages,
        });
        usedDayImages.push(image);
        return {
          key: `day-${day.day}-${idx}`,
          dayLabel: `Day ${day.day}`,
          timeLabel: day.timeOfDay || day.timeLabel || "Full Day",
          title: day.title,
          description:
            day.activity ||
            (Array.isArray(day.activities) ? day.activities[0] : "") ||
            pkg.summary,
          activities: Array.isArray(day.activities) ? day.activities : [],
          places: Array.isArray(day.places) ? day.places : [],
          atmosphere: day.atmosphere,
          image,
        };
      });
    }
    return [
      {
        key: "dest-main",
        dayLabel: `Day 1–${pkg.duration_days}`,
        timeLabel: `${pkg.duration_nights} Nights`,
        title: pkg.destination_name,
        description: pkg.summary,
        activities: [] as string[],
        places: [],
        atmosphere: theme.label,
        image: pkg.image_url,
      },
    ];
  }, [pkg, theme.label]);

  // Distinct destination photo gallery extracted from day stops & day cards (never inventing places)
  const itineraryHighlightLocations = useMemo(() => {
    const items: Array<{
      key: string;
      dayLabel: string;
      name: string;
      description: string;
      image: string;
    }> = [];
    const seenImages = new Set<string>();
    const seenNames = new Set<string>();

    for (const day of coveredPlaces) {
      if (day.places && day.places.length > 0) {
        for (let i = 0; i < day.places.length; i++) {
          const stop = day.places[i];
          if (!stop.image || seenNames.has(stop.name.toLowerCase())) continue;
          // Never repeat a photo on screen: skip a stop whose image is already
          // the day card hero (that place is shown there) or was already used
          // for another place in this itinerary.
          if (stop.image === day.image || seenImages.has(stop.image)) continue;
          seenNames.add(stop.name.toLowerCase());
          seenImages.add(stop.image);
          items.push({
            key: `${day.key}-stop-${i}`,
            dayLabel: day.dayLabel,
            name: stop.name,
            description: stop.description,
            image: stop.image,
          });
        }
      } else if (!seenImages.has(day.image)) {
        seenImages.add(day.image);
        items.push({
          key: `${day.key}-primary`,
          dayLabel: day.dayLabel,
          name: day.title,
          description: day.description,
          image: day.image,
        });
      }
    }
    return items;
  }, [coveredPlaces]);

  // Step 2 day card explore / review trigger
  const handleMarkDayReviewed = (dayKey: string) => {
    const nextMap = { ...exploredDayKeys, [dayKey]: true };
    setExploredDayKeys(nextMap);
    const allExplored =
      coveredPlaces.length > 0 && coveredPlaces.every((d) => Boolean(nextMap[d.key]));
    if (allExplored) {
      setItineraryReviewed(true);
      setAutoPaused(false);
      scheduleAutoStepTransition(
        1,
        2,
        "Trip plan checked ✓ Moving to What's Included...",
        780
      );
    }
  };

  const handleConfirmItineraryReviewed = () => {
    const allMap: Record<string, boolean> = {};
    for (const d of coveredPlaces) allMap[d.key] = true;
    setExploredDayKeys(allMap);
    setItineraryReviewed(true);
    setAutoPaused(false);
    scheduleAutoStepTransition(
      1,
      2,
      "Trip plan checked ✓ Moving to What's Included...",
      700
    );
  };

  // Step 3 inclusions review trigger
  const handleConfirmInclusionsReviewed = () => {
    setInclusionsReviewed(true);
    setAutoPaused(false);
    scheduleAutoStepTransition(
      2,
      3,
      "Got it ✓ Moving to Price Details...",
      700
    );
  };

  // Step 4 payment schedule / price review trigger
  const handleSelectPlanAndAdvance = (plan: PaymentPlan) => {
    setSelectedPaymentPlan(plan);
    setPriceReviewed(true);
    setAutoPaused(false);
    scheduleAutoStepTransition(
      3,
      4,
      `${plan === "advance" ? `${advancePercent}% Advance` : "Full Payment"} selected ✓ Moving to Your Details...`,
      800
    );
  };

  const handleTravellerCountStep = (nextCountRaw: number) => {
    clearPendingAutoTimer();
    const maxCap = pkg?.max_guests_per_booking || 8;
    const clamped = Math.max(1, Math.min(maxCap, nextCountRaw));
    const additional = [...form.additionalTravellers];
    while (additional.length < clamped - 1) additional.push("");
    setForm({
      ...form,
      travellerCount: clamped,
      additionalTravellers: additional.slice(0, Math.max(0, clamped - 1)),
    });
  };

  const toggleAddon = (addonId: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(addonId) ? prev.filter((x) => x !== addonId) : [...prev, addonId]
    );
  };

  // Step 5: Auto-advance ONLY once valid required details are completed (debounced after user stops typing)
  useEffect(() => {
    if (stepIdx !== 4) return;
    if (!isStep5Valid || !step5DirtyByUser || autoPaused || notesFocused) {
      return;
    }

    const handle = window.setTimeout(() => {
      scheduleAutoStepTransition(
        4,
        5,
        "Details look good ✓ Moving to Review Your Booking...",
        850
      );
    }, 1250);

    return () => {
      window.clearTimeout(handle);
    };
  }, [
    autoPaused,
    form,
    isStep5Valid,
    notesFocused,
    scheduleAutoStepTransition,
    selectedDepartureId,
    step5DirtyByUser,
    stepIdx,
  ]);

  // Step 6 -> Step 7: Persist authoritative reservation in backend & reuse if unchanged
  const handleProceedToPaymentStep = useCallback(async () => {
    if (inFlightBookingRef.current) return;
    if (!pkg || !selectedDeparture || !isStep5Valid) {
      setSubmitError("Please complete all required traveller details before continuing.");
      return;
    }
    if (pkg.publish_status !== "published") {
      setSubmitError("Owner Preview only — publish this package before booking.");
      return;
    }

    clearPendingAutoTimer();
    setSubmitError(null);
    setDuplicateBookingId(null);

    // Reuse existing unpaid booking if customer navigated Back without changing payload
    if (savedBooking && savedSignature === currentPayloadSignature) {
      goToStep(6, "next");
      return;
    }

    const activeKey =
      savedBooking && savedSignature !== currentPayloadSignature
        ? makeIdempotencyKey()
        : idempotencyKey;
    if (activeKey !== idempotencyKey) {
      setIdempotencyKey(activeKey);
    }

    inFlightBookingRef.current = true;
    setCreatingBooking(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingType: "fixed_package",
          idempotencyKey: activeKey,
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

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setAutoPaused(true);
        if (res.status === 401) {
          router.push(
            `/login?redirect=${encodeURIComponent(`/packages/${encodeURIComponent(pkg.slug)}`)}`
          );
          return;
        }
        setSubmitError(json?.error || "Could not save your booking. Please try again.");
        if (typeof json?.duplicateBookingId === "string" && json.duplicateBookingId) {
          setDuplicateBookingId(json.duplicateBookingId);
        }
        if (res.status !== 409) {
          setIdempotencyKey(makeIdempotencyKey());
        }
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
        setAutoPaused(true);
        setSubmitError(verification.error);
        return;
      }

      setSavedBooking(created);
      setSavedAccessToken(accessToken);
      setSavedSignature(currentPayloadSignature);
      goToStep(6, "next");
    } catch {
      setAutoPaused(true);
      setSubmitError("Connection error while saving your booking. Please try again.");
    } finally {
      inFlightBookingRef.current = false;
      setCreatingBooking(false);
    }
  }, [
    clearPendingAutoTimer,
    currentPayloadSignature,
    customReturnDate,
    form.additionalTravellers,
    form.bookingNotes,
    form.email,
    form.fullName,
    form.phone,
    form.travellerCount,
    goToStep,
    idempotencyKey,
    isStep5Valid,
    pkg,
    router,
    savedBooking,
    savedSignature,
    selectedAddonIds,
    selectedDeparture,
    selectedPaymentPlan,
  ]);

  // Step 6 clear short review countdown -> automatically creates reservation & transitions to Payment
  useEffect(() => {
    if (stepIdx !== 5) return;
    if (autoPaused || creatingBooking || submitError || pkg?.publish_status !== "published") {
      return;
    }

    const timer = window.setTimeout(() => {
      if (reviewSecondsLeft <= 1) {
        setReviewSecondsLeft(0);
        void handleProceedToPaymentStep();
      } else {
        setReviewSecondsLeft((s) => Math.max(0, s - 1));
      }
    }, reviewSecondsLeft <= 0 ? 150 : 1000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    autoPaused,
    creatingBooking,
    handleProceedToPaymentStep,
    pkg?.publish_status,
    reviewSecondsLeft,
    stepIdx,
    submitError,
  ]);

  // Step 7 -> Step 8 -> Step 9: Verify server booking & payment state before showing Booking Confirmed
  const handlePaymentSuccess = useCallback(
    async (info: DemoCheckoutSuccessInfo) => {
      setConfirmationError(null);
      setSavedBooking(info.booking);
      setPaidPaymentInfo({
        orderId: info.orderId,
        paymentId: info.paymentId,
        methodId: info.methodId,
      });
      goToStep(7, "next"); // Step 8: Processing Your Booking

      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const minAnimPromise = new Promise((r) => setTimeout(r, reduced ? 150 : 1200));

      try {
        const [verified] = await Promise.all([
          fetchAuthorizedBookingClient(info.booking.id, savedAccessToken),
          minAnimPromise,
        ]);

        if (!verified.ok || !verified.booking) {
          setConfirmationError(
            verified.error || "Unable to verify booking confirmation from the server."
          );
          goToStep(6, "back");
          return;
        }

        const isPaidOnServer =
          isBookingFullyPaid(verified.booking.payment_status) ||
          isBookingPartiallyPaid(verified.booking.payment_status);

        if (!isPaidOnServer) {
          setConfirmationError(
            "Server verification shows payment is not settled yet. Please complete payment."
          );
          setSavedBooking(verified.booking);
          goToStep(6, "back");
          return;
        }

        setSavedBooking(verified.booking);
        goToStep(8, "next"); // Step 9: Booking Confirmed
      } catch {
        setConfirmationError("Network error while verifying booking status on server.");
        goToStep(6, "back");
      }
    },
    [goToStep, savedAccessToken]
  );

  const animClass = slideDir === "next" ? "animate-step-next" : "animate-step-back";

  return (
    <main
      data-theme-key={theme.key}
      className="relative min-h-screen w-full text-[#FFFDFE] overflow-x-clip font-[family-name:var(--font-poppins)] transition-colors duration-700"
      style={{ backgroundColor: theme.baseBgColor }}
    >
      {/* Dynamic Bright Destination Backdrop & Atmospheric Overlays */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
        {pkg && (
          <Image
            key={theme.backdropImage}
            src={theme.backdropImage}
            alt=""
            fill
            priority
            sizes="100vw"
            unoptimized={
              theme.backdropImage.startsWith("/api/media/") ||
              theme.backdropImage.startsWith("http")
            }
            className="object-cover object-center scale-[1.02] transition-opacity duration-700"
            style={{ opacity: theme.backdropOpacity }}
          />
        )}
        <div
          className="absolute inset-0 transition-all duration-700"
          style={{ background: theme.backdropVeil }}
        />
        <div
          className="absolute -top-24 right-1/4 w-[620px] h-[560px] rounded-full transition-colors duration-700"
          style={{
            background: `radial-gradient(circle, ${theme.primaryGlow} 0%, transparent 70%)`,
          }}
        />
        <div
          className="absolute -bottom-24 left-10 w-[560px] h-[560px] rounded-full transition-colors duration-700"
          style={{
            background: `radial-gradient(circle, ${theme.secondaryGlow} 0%, transparent 70%)`,
          }}
        />
        <div
          className="absolute top-1/3 left-1/3 w-[480px] h-[480px] rounded-full transition-colors duration-700"
          style={{
            background: `radial-gradient(circle, ${theme.tertiaryGlow} 0%, transparent 70%)`,
          }}
        />
      </div>

      {/* Destination-themed Navbar ONLY inside the booking experience */}
      <BookingHeader
        subtitle={`${pkg ? pkg.destination_name.toUpperCase() : "CURATED"} BOOKING JOURNEY`}
        activeNav="packages"
        theme={theme}
      />

      <div ref={topAnchorRef} className="relative z-10 max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6">
        {/* Top Navigation Row & Destination Theme Pill */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/packages"
            className="px-3.5 py-1.5 rounded-full backdrop-blur-md text-xs font-mono uppercase tracking-wider text-[#FFFDFE] hover:opacity-90 transition-all"
            style={{
              backgroundColor: theme.badgeBg,
              border: `1px solid ${theme.navBorder}`,
            }}
          >
            ← All Travel Packages
          </Link>
          <span
            data-testid="destination-theme-pill"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full backdrop-blur-md text-[10px] font-mono uppercase tracking-widest shadow-sm"
            style={{
              backgroundColor: theme.badgeBg,
              border: `1px solid ${theme.badgeBorder}`,
              color: theme.badgeText,
            }}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: theme.accentColor }}
            />
            {theme.atmosphereNote}
          </span>
        </div>

        {/* Owner Preview Banner */}
        {isOwnerPreview && pkg && (
          <div className="p-3.5 rounded-2xl bg-[#FF9FC7]/20 backdrop-blur-md border border-[#FF9FC7]/50 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#FFD1E3]">
            <span>OWNER PREVIEW • Status: {pkg.publish_status.toUpperCase()}</span>
            <Link href={`/owner/packages/${encodeURIComponent(pkg.id)}`} className="underline text-white">
              ← Return to Package Editor
            </Link>
          </div>
        )}

        {loading ? (
          <div
            className="rounded-3xl p-12 text-center text-xs font-mono text-[#F8EFF8] backdrop-blur-xl"
            style={{
              backgroundColor: theme.cardBg,
              border: `1px solid ${theme.cardBorder}`,
            }}
          >
            Preparing your Tripora booking journey...
          </div>
        ) : loadError || !pkg || !pricing || !paymentBreakdown ? (
          <div
            className="rounded-3xl p-10 text-center space-y-4 backdrop-blur-xl"
            style={{
              backgroundColor: theme.cardBg,
              border: `1px solid ${theme.cardBorder}`,
            }}
          >
            <p className="text-base text-[#FFD1E3]">{loadError || "Travel package not found."}</p>
            <Link href="/packages" className="btn-tripora-cta inline-flex !py-2.5 !px-6 !text-xs">
              Browse Travel Packages
            </Link>
          </div>
        ) : (
          <>
            {/* Animated 9-Step Progress Indicator */}
            <nav
              aria-label="Booking Progress"
              className="rounded-[24px] p-4 sm:p-5 space-y-3 backdrop-blur-xl shadow-xl transition-colors duration-500"
              style={{
                backgroundColor: theme.cardBg,
                border: `1px solid ${theme.cardBorder}`,
              }}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono uppercase tracking-widest font-semibold" style={{ color: theme.accentColor }}>
                  Step {stepIdx + 1} of {BOOKING_STEPS.length} • {BOOKING_STEPS[stepIdx].label}
                </span>
                <span className="font-mono text-[#F8EFF8]/85 hidden sm:inline">
                  {pkg.destination_name}
                </span>
              </div>

              {/* Animated Progress Bar */}
              <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500 ease-out"
                  style={{
                    width: `${Math.round(((stepIdx + 1) / BOOKING_STEPS.length) * 100)}%`,
                    background: theme.ctaGradient,
                  }}
                />
              </div>

              {/* Step Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {BOOKING_STEPS.map((st, idx) => {
                  const isCurrent = idx === stepIdx;
                  const isCompleted = idx < stepIdx;
                  const canJumpBack = idx < stepIdx && stepIdx < 7;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      disabled={!canJumpBack}
                      onClick={() => canJumpBack && goToStep(idx, "back")}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-mono uppercase tracking-wider whitespace-nowrap border transition-all duration-300 ${
                        isCurrent
                          ? "font-bold scale-[1.03] shadow-md border-transparent"
                          : isCompleted
                            ? "bg-white/14 border-white/30 text-[#FFFDFE] hover:border-white/60 cursor-pointer"
                            : "bg-white/[0.05] border-white/15 text-[#F8EFF8]/55 cursor-default"
                      }`}
                      style={
                        isCurrent
                          ? { background: theme.ctaGradient, color: theme.ctaTextColor }
                          : undefined
                      }
                    >
                      0{st.id} {st.short}
                    </button>
                  );
                })}
              </div>
            </nav>

            {/* Auto-Transition Status Strip (cancelable whenever shown) */}
            {autoAdvanceNotice && (
              <div
                data-testid="auto-advance-banner"
                className="rounded-2xl px-4 py-3 backdrop-blur-xl flex flex-wrap items-center justify-between gap-3 text-xs font-mono shadow-lg"
                style={{
                  backgroundColor: theme.badgeBg,
                  border: `1px solid ${theme.badgeBorder}`,
                  color: theme.badgeText,
                }}
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full animate-ping"
                    style={{ backgroundColor: theme.accentColor }}
                  />
                  {autoAdvanceNotice}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    clearPendingAutoTimer();
                    setAutoPaused(true);
                  }}
                  className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/25 text-[10px] uppercase text-[#FFFDFE] cursor-pointer"
                >
                  Stay on Step
                </button>
              </div>
            )}

            {/* Primary Horizontal Animated Booking Card */}
            <div
              key={stepIdx}
              data-testid={`booking-step-${stepIdx + 1}`}
              className={`${animClass} rounded-[28px] backdrop-blur-2xl shadow-[0_24px_70px_rgba(0,0,0,0.45)] p-5 sm:p-9 space-y-7 transition-colors duration-500`}
              style={{
                backgroundColor: theme.cardBg,
                border: `1px solid ${theme.cardBorder}`,
              }}
            >
              {/* ============================================================ */}
              {/* STEP 1 — CHOOSE YOUR DESTINATION                             */}
              {/* ============================================================ */}
              {stepIdx === 0 && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase tracking-[0.2em] block mb-1.5"
                        style={{ color: theme.accentColor }}
                      >
                        STEP 1 • CHOOSE YOUR DESTINATION
                      </span>
                      <h1 className="font-[family-name:var(--font-playfair)] font-bold text-3xl sm:text-4xl text-[#FFFDFE] leading-tight">
                        {pkg.destination_name}
                      </h1>
                      <p className="text-xs font-mono text-[#F8EFF8]/85 mt-1">
                        {pkg.destination_region} • {pkg.title}
                      </p>
                    </div>
                    <div
                      className="rounded-2xl border border-white/20 px-4 py-3 text-right"
                      style={{ backgroundColor: theme.cardInnerBg }}
                    >
                      <span className="text-[10px] font-mono uppercase text-[#F8EFF8]/75 block">
                        Starting Price
                      </span>
                      <span
                        className="font-display font-extrabold text-2xl"
                        style={{ color: theme.accentColor }}
                      >
                        {formatINR(pkg.price_per_person)}
                      </span>
                      <span className="text-[10px] font-mono text-[#F8EFF8]/70 block">
                        per traveller
                      </span>
                    </div>
                  </div>

                  {/* Large Bright Destination Image */}
                  <div className="relative h-64 sm:h-80 w-full rounded-2xl overflow-hidden border border-white/20 shadow-2xl">
                    <Image
                      src={pkg.image_url}
                      alt={pkg.destination_name}
                      fill
                      priority
                      unoptimized={
                        pkg.image_url.startsWith("/api/media/") ||
                        pkg.image_url.startsWith("http")
                      }
                      sizes="(max-width: 1024px) 100vw, 960px"
                      className="object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                    <div className="absolute bottom-4 left-5 right-5 flex flex-wrap items-center justify-between gap-3">
                      <span className="px-3.5 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/25 text-xs font-mono text-[#FFFDFE]">
                        Duration: {pkg.duration_days} Days / {pkg.duration_nights} Nights
                      </span>
                      <span
                        className="px-3.5 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/25 text-xs font-mono"
                        style={{ color: theme.accentSoft }}
                      >
                        Up to {pkg.max_guests_per_booking} Guests
                      </span>
                    </div>
                  </div>

                  <p className="text-sm sm:text-base text-[#FFFDFE]/95 leading-relaxed">
                    {pkg.summary}
                  </p>

                  {/* Interactive Destination Switcher */}
                  {allPackages.length > 1 && !savedBooking && (
                    <div className="pt-3 border-t border-white/15 space-y-2.5">
                      <span className="text-[10px] font-mono uppercase tracking-widest text-[#F8EFF8]/80 block">
                        Switch Destination &amp; Instant Live Theme
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {allPackages.map((cand) => {
                          const picked = cand.slug === pkg.slug;
                          return (
                            <button
                              key={cand.id}
                              type="button"
                              onClick={() => handleSwitchPackage(cand)}
                              className={`px-3.5 py-2 rounded-full text-xs font-medium border transition-all cursor-pointer ${
                                picked
                                  ? "font-semibold text-[#FFFDFE]"
                                  : "bg-white/[0.06] border-white/20 text-[#F8EFF8] hover:border-white/45"
                              }`}
                              style={
                                picked
                                  ? {
                                      backgroundColor: theme.navActiveBg,
                                      borderColor: theme.navActiveBorder,
                                    }
                                  : undefined
                              }
                            >
                              {cand.destination_name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Destination Selection Action + Manual Controls */}
                  <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      data-testid="confirm-destination-action-btn"
                      onClick={handleConfirmDestination}
                      className={`px-5 py-3 rounded-full border text-xs font-mono uppercase tracking-wider transition-all cursor-pointer ${
                        destinationConfirmed
                          ? "bg-emerald-500/20 border-emerald-300/60 text-emerald-100"
                          : "bg-white/10 hover:bg-white/20 border-white/25 text-[#FFFDFE]"
                      }`}
                    >
                      {destinationConfirmed
                        ? `✓ ${pkg.destination_name} Selected`
                        : `✓ Lock ${pkg.destination_name} & Auto-Advance`}
                    </button>
                    <button
                      type="button"
                      data-testid="step-next-btn"
                      onClick={() => goToStep(1, "next")}
                      className="px-7 py-3.5 rounded-full font-semibold text-xs sm:text-sm uppercase tracking-wider shadow-lg hover:brightness-105 transition-all cursor-pointer"
                      style={{ background: theme.ctaGradient, color: theme.ctaTextColor }}
                    >
                      Next: Places We Cover →
                    </button>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 2 — PLACES WE COVER (DAY-WISE ITINERARY)                */}
              {/* ============================================================ */}
              {stepIdx === 1 && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase tracking-[0.2em] block mb-1.5"
                        style={{ color: theme.accentColor }}
                      >
                        STEP 2 • PLACES WE COVER ({pkg.duration_days}-DAY ITINERARY)
                      </span>
                      <h2 className="font-[family-name:var(--font-playfair)] font-bold text-2xl sm:text-3xl text-[#FFFDFE]">
                        Day-Wise Journey Through {pkg.destination_name}
                      </h2>
                      <p className="text-xs text-[#F8EFF8]/80 mt-1">
                        Tap each day card below to review it, or click Trip Plan Checked to continue.
                      </p>
                    </div>
                    <span
                      className="px-3.5 py-1.5 rounded-full border text-xs font-mono"
                      style={{
                        backgroundColor: theme.badgeBg,
                        borderColor: theme.badgeBorder,
                        color: theme.badgeText,
                      }}
                    >
                      {pkg.duration_days} Days / {pkg.duration_nights} Nights
                    </span>
                  </div>

                  {/* Day-Wise Itinerary Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {coveredPlaces.map((place) => {
                      const explored = Boolean(exploredDayKeys[place.key]);
                      return (
                        <article
                          key={place.key}
                          data-testid={`itinerary-day-card-${place.dayLabel.replace(/\s+/g, "-").toLowerCase()}`}
                          onClick={() => handleMarkDayReviewed(place.key)}
                          className={`rounded-2xl border overflow-hidden flex flex-col justify-between group cursor-pointer transition-all ${
                            explored ? "ring-1 ring-white/50 shadow-xl" : "hover:border-white/40"
                          }`}
                          style={{
                            backgroundColor: theme.cardInnerBg,
                            borderColor: explored ? theme.accentColor : "rgba(255,255,255,0.16)",
                          }}
                        >
                          <div>
                            <div className="relative h-44 w-full overflow-hidden border-b border-white/10">
                              <Image
                                src={place.image}
                                alt={place.title}
                                fill
                                unoptimized={
                                  place.image.startsWith("/api/media/") ||
                                  place.image.startsWith("http")
                                }
                                sizes="(max-width: 768px) 100vw, 33vw"
                                className="object-cover transition-transform duration-500 group-hover:scale-105"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                              <div className="absolute top-3 left-3 flex items-center gap-1.5">
                                <span
                                  className="px-2.5 py-0.5 rounded-full bg-black/70 border border-white/25 text-[10px] font-mono uppercase font-semibold"
                                  style={{ color: theme.accentColor }}
                                >
                                  {place.dayLabel}
                                </span>
                                {explored && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/80 text-[9px] font-mono uppercase text-white">
                                    ✓ Viewed
                                  </span>
                                )}
                              </div>
                              <span
                                className="absolute bottom-2.5 left-3 text-[10px] font-mono uppercase tracking-wider"
                                style={{ color: theme.accentSoft }}
                              >
                                {place.timeLabel}
                              </span>
                            </div>
                            <div className="p-4 space-y-2">
                              <h3 className="font-display font-bold text-base text-[#FFFDFE] leading-snug">
                                {place.title}
                              </h3>
                              <p className="text-xs text-[#F8EFF8]/90 leading-relaxed">
                                {place.description}
                              </p>
                              {place.activities && place.activities.length > 0 && (
                                <ul className="pt-1 space-y-1 text-[11px] text-[#F8EFF8]/75">
                                  {place.activities.slice(0, 2).map((act, aIdx) => (
                                    <li key={aIdx} className="flex items-start gap-1.5">
                                      <span style={{ color: theme.accentColor }}>•</span>
                                      <span>{act}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                          {place.atmosphere && (
                            <div
                              className="px-4 py-2.5 border-t border-white/10 text-[10px] font-mono"
                              style={{ color: theme.accentSoft }}
                            >
                              ✦ {place.atmosphere}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>

                  {/* Responsive Multi-Location Image Gallery (shown when days have stop photos) */}
                  {itineraryHighlightLocations.length >= 1 && (
                    <div className="pt-2 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[10px] font-mono uppercase tracking-widest"
                          style={{ color: theme.accentColor }}
                        >
                          Key Places &amp; Landmarks Covered Across This Route ({itineraryHighlightLocations.length})
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                        {itineraryHighlightLocations.map((loc) => (
                          <div
                            key={loc.key}
                            data-testid="itinerary-location-card"
                            className="rounded-xl border border-white/15 overflow-hidden flex gap-3 p-2.5 items-center"
                            style={{ backgroundColor: theme.cardInnerBg }}
                          >
                            <div className="relative w-20 h-20 rounded-lg overflow-hidden flex-shrink-0 border border-white/15">
                              <Image
                                src={loc.image}
                                alt={loc.name}
                                fill
                                unoptimized={
                                  loc.image.startsWith("/api/media/") ||
                                  loc.image.startsWith("http")
                                }
                                sizes="96px"
                                className="object-cover"
                              />
                            </div>
                            <div className="min-w-0 space-y-1">
                              <span
                                className="text-[9px] font-mono uppercase block"
                                style={{ color: theme.accentColor }}
                              >
                                {loc.dayLabel}
                              </span>
                              <h4 className="font-semibold text-xs text-[#FFFDFE] leading-snug">
                                {loc.name}
                              </h4>
                              <p className="text-[11px] text-[#F8EFF8]/75 line-clamp-2 leading-snug">
                                {loc.description}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      data-testid="step-back-btn"
                      onClick={() => goToStep(0, "back")}
                      className="px-5 py-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-xs font-mono uppercase text-[#FFFDFE] cursor-pointer"
                    >
                      ← Back
                    </button>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        data-testid="mark-itinerary-reviewed-btn"
                        onClick={handleConfirmItineraryReviewed}
                        className={`px-4 py-3 rounded-full border text-xs font-mono uppercase transition-all cursor-pointer ${
                          itineraryReviewed
                            ? "bg-emerald-500/20 border-emerald-300/60 text-emerald-100"
                            : "bg-white/10 hover:bg-white/20 border-white/25 text-[#FFFDFE]"
                        }`}
                      >
                        {itineraryReviewed ? "✓ Trip Plan Checked" : "✓ I've Checked the Trip Plan"}
                      </button>
                      <button
                        type="button"
                        data-testid="step-next-btn"
                        onClick={() => goToStep(2, "next")}
                        className="px-7 py-3.5 rounded-full font-semibold text-xs sm:text-sm uppercase tracking-wider shadow-lg hover:brightness-105 transition-all cursor-pointer"
                        style={{ background: theme.ctaGradient, color: theme.ctaTextColor }}
                      >
                        Next: What&apos;s Included →
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 3 — WHAT'S INCLUDED AND NOT INCLUDED                    */}
              {/* ============================================================ */}
              {stepIdx === 2 && (
                <div className="space-y-6">
                  <div>
                    <span
                      className="text-[10px] font-mono uppercase tracking-[0.2em] block mb-1.5"
                      style={{ color: theme.accentColor }}
                    >
                      STEP 3 • WHAT&apos;S INCLUDED AND NOT INCLUDED
                    </span>
                    <h2 className="font-[family-name:var(--font-playfair)] font-bold text-2xl sm:text-3xl text-[#FFFDFE]">
                      Transparent Package Scope
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="rounded-2xl bg-emerald-950/35 border border-emerald-400/35 p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display font-bold text-lg text-emerald-200">
                          What&apos;s Included
                        </h3>
                        <span className="text-[10px] font-mono uppercase text-emerald-300">
                          {pkg.inclusions.length} items
                        </span>
                      </div>
                      {pkg.inclusions.length === 0 ? (
                        <p className="text-xs text-[#F8EFF8]/75">
                          No included items listed for this trip.
                        </p>
                      ) : (
                        <ul className="space-y-2.5 text-xs text-[#FFFDFE]/95">
                          {pkg.inclusions.map((inc, idx) => (
                            <li key={idx} className="flex items-start gap-2.5">
                              <span className="text-emerald-300 font-bold mt-0.5">✓</span>
                              <span>{inc}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {pkg.accommodation_details && (
                        <div className="pt-3 border-t border-white/10 text-[11px] text-[#F8EFF8]/85">
                          <strong className="text-emerald-200 block mb-0.5">Hotel Stay:</strong>
                          {pkg.accommodation_details}
                        </div>
                      )}
                      {pkg.transportation_details && (
                        <div className="text-[11px] text-[#F8EFF8]/85">
                          <strong className="text-emerald-200 block mb-0.5">Travel &amp; Transfers:</strong>
                          {pkg.transportation_details}
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl bg-rose-950/30 border border-rose-400/30 p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display font-bold text-lg text-rose-200">
                          What&apos;s Not Included
                        </h3>
                        <span className="text-[10px] font-mono uppercase text-rose-300">
                          {pkg.exclusions.length} items
                        </span>
                      </div>
                      {pkg.exclusions.length === 0 ? (
                        <p className="text-xs text-[#F8EFF8]/75">
                          No extra items listed here.
                        </p>
                      ) : (
                        <ul className="space-y-2.5 text-xs text-[#F8EFF8]/90">
                          {pkg.exclusions.map((exc, idx) => (
                            <li key={idx} className="flex items-start gap-2.5">
                              <span className="text-rose-300 font-bold mt-0.5">✕</span>
                              <span>{exc}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {pkg.cancellation_policy && (
                        <div className="pt-3 border-t border-white/10 text-[11px] text-[#F8EFF8]/85">
                          <strong className="text-[#FFD1E3] block mb-0.5">
                            Cancellation Policy:
                          </strong>
                          {pkg.cancellation_policy}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Optional Package Add-Ons (real package data only) */}
                  {pkg.optional_addons && pkg.optional_addons.length > 0 && (
                    <div className="pt-2 space-y-3">
                      <span
                        className="text-[10px] font-mono uppercase tracking-widest block"
                        style={{ color: theme.accentSoft }}
                      >
                        Optional Package Add-Ons
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {pkg.optional_addons.map((addon) => {
                          const picked = selectedAddonIds.includes(addon.id);
                          return (
                            <button
                              key={addon.id}
                              type="button"
                              onClick={() => toggleAddon(addon.id)}
                              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-1 ${
                                picked
                                  ? "bg-white/12 shadow-md"
                                  : "bg-white/[0.04] border-white/15 hover:border-white/35"
                              }`}
                              style={
                                picked
                                  ? { borderColor: theme.accentColor }
                                  : undefined
                              }
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-xs text-[#FFFDFE]">
                                  {addon.name}
                                </span>
                                <span
                                  className="font-mono text-xs font-bold"
                                  style={{ color: theme.accentColor }}
                                >
                                  +{formatINR(addon.price)}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#F8EFF8]/80">{addon.description}</p>
                              <span
                                className="text-[10px] font-mono uppercase block"
                                style={{ color: theme.accentSoft }}
                              >
                                {picked ? "✓ Added" : "+ Add"} (
                                {addon.pricingMode === "per_person" ? "Per Person" : "Per Booking"})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      data-testid="step-back-btn"
                      onClick={() => goToStep(1, "back")}
                      className="px-5 py-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-xs font-mono uppercase text-[#FFFDFE] cursor-pointer"
                    >
                      ← Back
                    </button>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        data-testid="confirm-inclusions-reviewed-btn"
                        onClick={handleConfirmInclusionsReviewed}
                        className={`px-4 py-3 rounded-full border text-xs font-mono uppercase transition-all cursor-pointer ${
                          inclusionsReviewed
                            ? "bg-emerald-500/20 border-emerald-300/60 text-emerald-100"
                            : "bg-white/10 hover:bg-white/20 border-white/25 text-[#FFFDFE]"
                        }`}
                      >
                        {inclusionsReviewed
                          ? "✓ Checked"
                          : "✓ Got It, Continue"}
                      </button>
                      <button
                        type="button"
                        data-testid="step-next-btn"
                        onClick={() => goToStep(3, "next")}
                        className="px-7 py-3.5 rounded-full font-semibold text-xs sm:text-sm uppercase tracking-wider shadow-lg hover:brightness-105 transition-all cursor-pointer"
                        style={{ background: theme.ctaGradient, color: theme.ctaTextColor }}
                      >
                        Next: Price Details →
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 4 — PRICE BREAKDOWN                                     */}
              {/* ============================================================ */}
              {stepIdx === 3 && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase tracking-[0.2em] block mb-1.5"
                        style={{ color: theme.accentColor }}
                      >
                        STEP 4 • PRICE DETAILS
                      </span>
                      <h2 className="font-[family-name:var(--font-playfair)] font-bold text-2xl sm:text-3xl text-[#FFFDFE]">
                        Simple Price Summary
                      </h2>
                    </div>

                    {/* Interactive Traveller Count Stepper */}
                    <div
                      className="flex items-center gap-3 rounded-full border border-white/20 px-3.5 py-2"
                      style={{ backgroundColor: theme.cardInnerBg }}
                    >
                      <span className="text-[11px] font-mono uppercase text-[#F8EFF8]">
                        Travellers:
                      </span>
                      <button
                        type="button"
                        aria-label="Decrease travellers"
                        onClick={() => handleTravellerCountStep(form.travellerCount - 1)}
                        disabled={form.travellerCount <= 1}
                        className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-sm font-bold disabled:opacity-40 cursor-pointer"
                      >
                        −
                      </button>
                      <span
                        data-testid="pricing-traveller-count"
                        className="font-mono font-bold text-sm w-6 text-center"
                        style={{ color: theme.accentColor }}
                      >
                        {form.travellerCount}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase travellers"
                        onClick={() => handleTravellerCountStep(form.travellerCount + 1)}
                        disabled={form.travellerCount >= pkg.max_guests_per_booking}
                        className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-sm font-bold disabled:opacity-40 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div
                    className="rounded-2xl border border-white/15 p-6 space-y-3.5 text-sm"
                    style={{ backgroundColor: theme.cardInnerBg }}
                  >
                    <div className="flex justify-between gap-3">
                      <span className="text-[#F8EFF8]/85">Per-Person Package Rate</span>
                      <span className="font-mono text-[#FFFDFE]">
                        {formatINR(pkg.price_per_person)} / person
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-[#F8EFF8]/85">
                        Original Package Price ({form.travellerCount} ×{" "}
                        {formatINR(pkg.price_per_person)})
                      </span>
                      <span className="font-mono font-semibold text-[#FFFDFE]">
                        {formatINR(pricing.priceSnapshot.baseSubtotal)}
                      </span>
                    </div>

                    {pricing.priceSnapshot.addonsTotal > 0 && (
                      <div className="flex justify-between gap-3">
                        <span className="text-[#F8EFF8]/85">
                          Selected Add-Ons ({pricing.selectedAddons.length})
                        </span>
                        <span className="font-mono text-[#FFD1E3]">
                          +{formatINR(pricing.priceSnapshot.addonsTotal)}
                        </span>
                      </div>
                    )}

                    {pricing.priceSnapshot.discountAmount > 0 ? (
                      <div className="flex justify-between gap-3 text-emerald-300">
                        <span>
                          Group Discount ({pkg.group_discount_percent}% off for{" "}
                          {pkg.group_discount_threshold}+ travellers)
                        </span>
                        <span className="font-mono font-semibold">
                          −{formatINR(pricing.priceSnapshot.discountAmount)}
                        </span>
                      </div>
                    ) : (
                      pkg.group_discount_percent > 0 && (
                        <div className="flex justify-between gap-3 text-xs text-[#F8EFF8]/70">
                          <span>
                            Group Discount ({pkg.group_discount_percent}% applies at{" "}
                            {pkg.group_discount_threshold}+ travellers)
                          </span>
                          <span className="font-mono">₹0</span>
                        </div>
                      )
                    )}

                    <div className="flex justify-between gap-3">
                      <span className="text-[#F8EFF8]/85">
                        Taxes &amp; Hospitality Fee ({pricing.priceSnapshot.taxRatePercent}%)
                      </span>
                      <span className="font-mono text-[#FFFDFE]">
                        +{formatINR(pricing.priceSnapshot.taxAmount)}
                      </span>
                    </div>

                    <div className="pt-4 border-t border-white/15 flex items-baseline justify-between gap-3">
                      <span className="font-mono text-xs uppercase tracking-wider text-[#F8EFF8]">
                        Final Package Amount
                      </span>
                      <span
                        data-testid="pricing-final-amount"
                        className="font-display font-extrabold text-3xl"
                        style={{ color: theme.accentColor }}
                      >
                        {formatINR(pricing.priceSnapshot.finalAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Full vs 20% Advance Selector (Selecting a plan triggers automatic transition) */}
                  <div className="space-y-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#F8EFF8]/80 block">
                      Select Full or {advancePercent}% Advance Payment to Continue Automatically
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <button
                        type="button"
                        data-testid="step4-select-full-btn"
                        onClick={() => handleSelectPlanAndAdvance("full")}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          selectedPaymentPlan === "full"
                            ? "bg-white/12 shadow-lg"
                            : "bg-white/[0.04] border-white/15 hover:border-white/35"
                        }`}
                        style={
                          selectedPaymentPlan === "full"
                            ? { borderColor: theme.accentColor }
                            : undefined
                        }
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-semibold text-sm text-[#FFFDFE]">
                            Pay Full Amount (100%)
                          </span>
                          <span
                            className="font-mono font-bold text-sm"
                            style={{ color: theme.accentColor }}
                          >
                            {formatINR(pricing.priceSnapshot.finalAmount)}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#F8EFF8]/75 block mt-1">
                          Complete settlement during checkout
                        </span>
                      </button>

                      <button
                        type="button"
                        data-testid="step4-select-advance-btn"
                        onClick={() => handleSelectPlanAndAdvance("advance")}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          selectedPaymentPlan === "advance"
                            ? "bg-[#16B8B0]/20 border-[#16B8B0] shadow-lg"
                            : "bg-white/[0.04] border-white/15 hover:border-white/35"
                        }`}
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-semibold text-sm text-[#FFFDFE]">
                            Pay {advancePercent}% Advance Now
                          </span>
                          <span className="font-mono font-bold text-sm text-[#7EEAE4]">
                            {formatINR(
                              calculatePaymentAmounts({
                                totalAmount: pricing.priceSnapshot.finalAmount,
                                requestedPlan: "advance",
                                advancePercent,
                              }).amountPayableNow
                            )}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#F8EFF8]/75 block mt-1">
                          Remaining balance payable before departure
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      data-testid="step-back-btn"
                      onClick={() => goToStep(2, "back")}
                      className="px-5 py-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-xs font-mono uppercase text-[#FFFDFE] cursor-pointer"
                    >
                      ← Back
                    </button>
                    <button
                      type="button"
                      data-testid="step-next-btn"
                      onClick={() => {
                        setPriceReviewed(true);
                        goToStep(4, "next");
                      }}
                      className="px-7 py-3.5 rounded-full font-semibold text-xs sm:text-sm uppercase tracking-wider shadow-lg hover:brightness-105 transition-all cursor-pointer"
                      style={{ background: theme.ctaGradient, color: theme.ctaTextColor }}
                    >
                      {priceReviewed ? "Next: Your Details →" : "Next: Your Details →"}
                    </button>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 5 — CUSTOMER DETAILS                                    */}
              {/* ============================================================ */}
              {stepIdx === 4 && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase tracking-[0.2em] block mb-1.5"
                        style={{ color: theme.accentColor }}
                      >
                        STEP 5 • YOUR DETAILS
                      </span>
                      <h2 className="font-[family-name:var(--font-playfair)] font-bold text-2xl sm:text-3xl text-[#FFFDFE]">
                        Travel Date &amp; Your Details
                      </h2>
                    </div>
                    {isStep5Valid && (
                      <span className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-mono uppercase text-emerald-200">
                        ✓ All Required Details Validated
                      </span>
                    )}
                  </div>

                  {/* Departure Date Selector */}
                  <div
                    className="rounded-2xl border border-white/15 p-5 space-y-4"
                    style={{ backgroundColor: theme.cardInnerBg }}
                  >
                    <span
                      className="text-[11px] font-mono uppercase tracking-wider block"
                      style={{ color: theme.accentSoft }}
                    >
                      Select Departure Date *
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {pkg.departures.map((dep) => {
                        const slots = Math.max(0, dep.total_slots - dep.booked_slots);
                        const picked = dep.id === selectedDepartureId;
                        return (
                          <button
                            key={dep.id}
                            type="button"
                            onClick={() => {
                              setStep5DirtyByUser(true);
                              setAutoPaused(false);
                              setSelectedDepartureId(dep.id);
                              setCustomReturnDate(dep.return_date);
                            }}
                            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                              picked
                                ? "bg-white/14 shadow-md"
                                : dep.is_available
                                  ? "bg-white/[0.04] border-white/15 hover:border-white/35"
                                  : "bg-white/[0.02] border-white/10 opacity-55"
                            }`}
                            style={picked ? { borderColor: theme.accentColor } : undefined}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-sm font-semibold text-[#FFFDFE]">
                                {dep.departure_date}
                              </span>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/12 text-[#FFD1E3]">
                                {dep.is_available ? `${slots} spots left` : "Sold Out"}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono text-[#F8EFF8]/75 block mt-1">
                              Return: {dep.return_date}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {customerFieldErrors.departure && (
                      <p className="text-xs font-mono text-[#FF9FC7]">
                        {customerFieldErrors.departure}
                      </p>
                    )}
                  </div>

                  {/* Reuse Existing TravellerDetailsForm Component */}
                  <div
                    onFocusCapture={(e) => {
                      if (e.target instanceof HTMLTextAreaElement) {
                        setNotesFocused(true);
                        clearPendingAutoTimer();
                      }
                    }}
                    onBlurCapture={(e) => {
                      if (e.target instanceof HTMLTextAreaElement) {
                        setNotesFocused(false);
                      }
                    }}
                  >
                    <TravellerDetailsForm
                      value={form}
                      onChange={(nextForm) => {
                        setStep5DirtyByUser(true);
                        setAutoPaused(false);
                        setForm(nextForm);
                      }}
                      maxTravellers={pkg.max_guests_per_booking}
                      fieldErrors={customerFieldErrors}
                    />
                  </div>

                  <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      data-testid="step-back-btn"
                      onClick={() => goToStep(3, "back")}
                      className="px-5 py-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-xs font-mono uppercase text-[#FFFDFE] cursor-pointer"
                    >
                      ← Back
                    </button>
                    <button
                      type="button"
                      data-testid="step-next-btn"
                      disabled={!isStep5Valid}
                      onClick={() => goToStep(5, "next")}
                      className="px-7 py-3.5 rounded-full font-semibold text-xs sm:text-sm uppercase tracking-wider shadow-lg hover:brightness-105 transition-all disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      style={{ background: theme.ctaGradient, color: theme.ctaTextColor }}
                    >
                      Next: Review Your Booking →
                    </button>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 6 — REVIEW YOUR BOOKING (Short Review Window + Manual)  */}
              {/* ============================================================ */}
              {stepIdx === 5 && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase tracking-[0.2em] block mb-1.5"
                        style={{ color: theme.accentColor }}
                      >
                        STEP 6 • REVIEW YOUR BOOKING
                      </span>
                      <h2 className="font-[family-name:var(--font-playfair)] font-bold text-2xl sm:text-3xl text-[#FFFDFE]">
                        Confirm Trip Summary Before Payment
                      </h2>
                    </div>
                    {!autoPaused && !submitError && pkg.publish_status === "published" && (
                      <div
                        data-testid="review-countdown-pill"
                        className="px-3.5 py-1.5 rounded-full flex items-center gap-2 text-[11px] font-mono"
                        style={{
                          backgroundColor: theme.badgeBg,
                          border: `1px solid ${theme.badgeBorder}`,
                          color: theme.badgeText,
                        }}
                      >
                        <span>
                          {creatingBooking
                            ? "Saving reservation..."
                            : `Reviewing • Opening Payment in ${reviewSecondsLeft}s`}
                        </span>
                        {!creatingBooking && (
                          <button
                            type="button"
                            onClick={() => setAutoPaused(true)}
                            className="underline text-white cursor-pointer"
                          >
                            Pause
                          </button>
                        )}
                      </div>
                    )}
                    {autoPaused && !submitError && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewSecondsLeft(REVIEW_COUNTDOWN_SECONDS);
                          setAutoPaused(false);
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/25 text-[11px] font-mono text-[#FFFDFE] cursor-pointer"
                      >
                        ▶ Resume Auto-Continue
                      </button>
                    )}
                  </div>

                  <div
                    className="rounded-2xl border border-white/15 p-5 sm:p-6 flex flex-col sm:flex-row gap-5 items-center"
                    style={{ backgroundColor: theme.cardInnerBg }}
                  >
                    <div className="relative w-full sm:w-44 h-36 rounded-2xl overflow-hidden border border-white/20 flex-shrink-0">
                      <Image
                        src={pkg.image_url}
                        alt={pkg.destination_name}
                        fill
                        sizes="180px"
                        className="object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2 text-xs">
                      <span
                        className="text-[10px] font-mono uppercase block"
                        style={{ color: theme.accentSoft }}
                      >
                        {pkg.destination_name} • {pkg.duration_days}D / {pkg.duration_nights}N
                      </span>
                      <h3 className="font-display font-bold text-xl text-[#FFFDFE]">
                        {pkg.title}
                      </h3>
                      <p className="text-[#F8EFF8]/90">
                        Travel Dates:{" "}
                        <strong className="font-mono text-white">
                          {selectedDeparture?.departure_date}
                        </strong>{" "}
                        →{" "}
                        <strong className="font-mono text-white">
                          {customReturnDate || selectedDeparture?.return_date}
                        </strong>
                      </p>
                      <p className="text-[#F8EFF8]/85">
                        Places Covered: {coveredPlaces.map((p) => p.title).join(" • ")}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div
                      className="rounded-2xl border border-white/15 p-5 space-y-2"
                      style={{ backgroundColor: theme.cardInnerBg }}
                    >
                      <h4
                        className="font-mono uppercase tracking-wider"
                        style={{ color: theme.accentSoft }}
                      >
                        Traveller Summary ({form.travellerCount}{" "}
                        {form.travellerCount === 1 ? "Guest" : "Guests"})
                      </h4>
                      <p className="text-[#FFFDFE] font-semibold">{form.fullName}</p>
                      <p className="font-mono text-[#F8EFF8]/85">{form.email}</p>
                      <p className="font-mono text-[#F8EFF8]/85">{form.phone}</p>
                      {form.travellerCount > 1 && (
                        <p className="text-[#F8EFF8]/75 pt-1">
                          Co-travellers:{" "}
                          {form.additionalTravellers
                            .slice(0, form.travellerCount - 1)
                            .join(", ")}
                        </p>
                      )}
                    </div>

                    <div
                      className="rounded-2xl border border-white/15 p-5 space-y-2"
                      style={{ backgroundColor: theme.cardInnerBg }}
                    >
                      <h4
                        className="font-mono uppercase tracking-wider"
                        style={{ color: theme.accentSoft }}
                      >
                        What&apos;s Included &amp; Price
                      </h4>
                      <p className="text-emerald-200">
                        ✓ {pkg.inclusions.slice(0, 2).join(" • ")}
                      </p>
                      {pkg.exclusions.length > 0 && (
                        <p className="text-rose-200/85">
                          ✕ Not included: {pkg.exclusions.slice(0, 2).join(" • ")}
                        </p>
                      )}
                      <div className="pt-2 border-t border-white/10 space-y-1 font-mono">
                        <div className="flex justify-between">
                          <span className="text-[#F8EFF8]/75">Original Price</span>
                          <span>{formatINR(pricing.priceSnapshot.baseSubtotal)}</span>
                        </div>
                        {pricing.priceSnapshot.discountAmount > 0 && (
                          <div className="flex justify-between text-emerald-300">
                            <span>Discount ({pkg.group_discount_percent}%)</span>
                            <span>−{formatINR(pricing.priceSnapshot.discountAmount)}</span>
                          </div>
                        )}
                        <div
                          className="flex justify-between font-bold text-sm pt-1"
                          style={{ color: theme.accentColor }}
                        >
                          <span>
                            Final Amount ({selectedPaymentPlan === "advance" ? `${advancePercent}% Advance` : "Full"})
                          </span>
                          <span>{formatINR(paymentBreakdown.amountPayableNow)}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      className="p-4 rounded-2xl bg-rose-500/20 border border-rose-400/50 text-xs font-mono text-rose-100 flex flex-wrap items-center justify-between gap-3"
                    >
                      <span>{submitError}</span>
                      {duplicateBookingId && (
                        <Link
                          href={`/bookings/${encodeURIComponent(duplicateBookingId)}/checkout`}
                          className="btn-tripora-cta !py-2 !px-4 !text-xs"
                        >
                          Open Existing Booking →
                        </Link>
                      )}
                    </div>
                  )}

                  <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      data-testid="step-back-btn"
                      onClick={() => goToStep(4, "back")}
                      className="px-5 py-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-xs font-mono uppercase text-[#FFFDFE] cursor-pointer"
                    >
                      ← Back
                    </button>
                    <button
                      type="button"
                      data-testid="review-continue-payment-btn"
                      disabled={creatingBooking}
                      onClick={() => void handleProceedToPaymentStep()}
                      className="px-7 py-3.5 rounded-full font-semibold text-xs sm:text-sm uppercase tracking-wider shadow-lg hover:brightness-105 transition-all disabled:opacity-60 cursor-pointer"
                      style={{ background: theme.ctaGradient, color: theme.ctaTextColor }}
                    >
                      {creatingBooking
                        ? "Saving Booking..."
                        : `Continue to Payment (${formatINR(paymentBreakdown.amountPayableNow)}) →`}
                    </button>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 7 — PAYMENT PAGE (Wallet & Scan QR Demo Gateway)        */}
              {/* ============================================================ */}
              {stepIdx === 6 && savedBooking && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase tracking-[0.2em] block mb-1"
                        style={{ color: theme.accentColor }}
                      >
                        STEP 7 • PAYMENT PAGE (DEMO MODE)
                      </span>
                      <h2 className="font-[family-name:var(--font-playfair)] font-bold text-2xl sm:text-3xl text-[#FFFDFE]">
                        Complete Simulated Payment • {savedBooking.booking_reference}
                      </h2>
                    </div>
                    <span className="px-3.5 py-1.5 rounded-full bg-[#16B8B0]/18 border border-[#16B8B0]/55 text-[11px] font-mono text-[#7EEAE4]">
                      DEMO PAYMENT ONLY — NO REAL DEBIT
                    </span>
                  </div>

                  {confirmationError && (
                    <div
                      role="alert"
                      className="p-4 rounded-2xl bg-rose-500/20 border border-rose-400/50 text-xs font-mono text-rose-100"
                    >
                      {confirmationError}
                    </div>
                  )}

                  <DemoCheckoutWidget
                    booking={savedBooking}
                    accessToken={savedAccessToken}
                    initialPlan={selectedPaymentPlan}
                    theme={theme}
                    onBookingUpdated={setSavedBooking}
                    onPaymentSuccess={(info) => void handlePaymentSuccess(info)}
                    onBack={() => goToStep(5, "back")}
                    backLabel="← Back to Review"
                  />
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 8 — PROCESSING YOUR BOOKING                             */}
              {/* ============================================================ */}
              {stepIdx === 7 && (
                <div
                  data-testid="booking-processing-screen"
                  className="py-12 sm:py-16 text-center space-y-6"
                >
                  <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
                    <div
                      className="absolute inset-0 rounded-full border-2 border-dashed animate-tripora-orbit"
                      style={{ borderColor: theme.accentColor }}
                    />
                    <div className="absolute inset-2.5 rounded-full border-2 border-[#FF9FC7]/65 border-t-[#16B8B0] animate-tripora-orbit-reverse" />
                    <span
                      className="font-display font-black text-xl tracking-widest"
                      style={{ color: theme.accentColor }}
                    >
                      T
                    </span>
                  </div>

                  <div className="space-y-2">
                    <span className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#7EEAE4] block">
                      STEP 8 • VERIFYING SERVER CONFIRMATION
                    </span>
                    <h2 className="font-[family-name:var(--font-playfair)] font-bold text-3xl text-[#FFFDFE]">
                      Processing Your Booking...
                    </h2>
                    <p className="text-xs sm:text-sm text-[#F8EFF8]/90 max-w-md mx-auto leading-relaxed">
                      Verifying your Tripora Demo payment and confirming your booking{" "}
                      <strong className="font-mono" style={{ color: theme.accentColor }}>
                        {savedBooking?.booking_reference}
                      </strong>
                      .
                    </p>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* STEP 9 — BOOKING CONFIRMED                                   */}
              {/* ============================================================ */}
              {stepIdx === 8 && savedBooking && (
                <div data-testid="booking-confirmed-screen" className="space-y-7">
                  <div className="text-center space-y-3">
                    <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center text-2xl text-emerald-300 animate-tripora-success">
                      ✓
                    </div>
                    <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#16B8B0]/18 border border-[#16B8B0]/50 text-[10px] font-mono uppercase tracking-widest text-[#7EEAE4]">
                      STEP 9 • DEMO PAYMENT RECEIPT (SIMULATED — NO REAL MONEY TRANSFERRED)
                    </span>
                    <h2 className="font-[family-name:var(--font-playfair)] font-bold text-3xl sm:text-4xl text-[#FFFDFE]">
                      Booking Confirmed
                    </h2>
                    <p className="text-xs sm:text-sm text-[#F8EFF8]/90 max-w-lg mx-auto">
                      Your booking is confirmed and saved under your account.
                    </p>
                  </div>

                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs p-5 sm:p-6 rounded-2xl border border-white/15"
                    style={{ backgroundColor: theme.cardInnerBg }}
                  >
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase block"
                        style={{ color: theme.accentSoft }}
                      >
                        Booking Reference
                      </span>
                      <span
                        data-testid="confirmed-booking-reference"
                        className="font-mono font-bold text-base"
                        style={{ color: theme.accentColor }}
                      >
                        {savedBooking.booking_reference}
                      </span>
                    </div>
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase block"
                        style={{ color: theme.accentSoft }}
                      >
                        Destination &amp; Package
                      </span>
                      <span className="font-semibold text-[#FFFDFE]">
                        {savedBooking.destination_name} — {savedBooking.trip_title}
                      </span>
                    </div>
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase block"
                        style={{ color: theme.accentSoft }}
                      >
                        Travel Dates
                      </span>
                      <span className="font-mono text-[#FFFDFE]">
                        {savedBooking.departure_date}
                        {savedBooking.return_date ? ` → ${savedBooking.return_date}` : ""}
                      </span>
                    </div>
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase block"
                        style={{ color: theme.accentSoft }}
                      >
                        Travellers
                      </span>
                      <span className="font-mono text-[#FFFDFE]">
                        {savedBooking.traveller_count}{" "}
                        {savedBooking.traveller_count === 1 ? "Traveller" : "Travellers"}
                      </span>
                    </div>
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase block"
                        style={{ color: theme.accentSoft }}
                      >
                        Amount Paid (Demo Simulated)
                      </span>
                      <span className="font-display font-extrabold text-lg text-emerald-300">
                        {formatINR(savedBooking.amount_paid ?? 0)}
                      </span>
                      {(savedBooking.remaining_balance ?? 0) > 0 && (
                        <span className="block font-mono text-[11px] text-amber-200 mt-0.5">
                          Remaining balance: {formatINR(savedBooking.remaining_balance ?? 0)}
                        </span>
                      )}
                    </div>
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase block"
                        style={{ color: theme.accentSoft }}
                      >
                        Transaction Reference
                      </span>
                      <span className="font-mono text-[#F8EFF8] break-all">
                        {savedBooking.gateway_order_id || paidPaymentInfo?.orderId || "DEMO-TXN"}
                      </span>
                    </div>
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase block"
                        style={{ color: theme.accentSoft }}
                      >
                        Booking Status
                      </span>
                      <span className="font-mono text-[#FFD1E3]">
                        {formatBookingStatusLabel(savedBooking.booking_status)} •{" "}
                        {formatPaymentStatusLabel(savedBooking.payment_status)}
                      </span>
                    </div>
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase block"
                        style={{ color: theme.accentSoft }}
                      >
                        Payment Option (Simulated)
                      </span>
                      <span className="font-mono text-[#7EEAE4]">
                        {formatPaymentMethodLabel(
                          paidPaymentInfo?.methodId ||
                            savedBooking.payments?.[0]?.payment_method ||
                            "upi_qr"
                        )}{" "}
                        (DEMO)
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      data-testid="download-receipt-btn"
                      onClick={() =>
                        downloadBookingReceipt(
                          savedBooking,
                          paidPaymentInfo?.methodId ||
                            savedBooking.payments?.[0]?.payment_method
                        )
                      }
                      className="px-6 py-3.5 rounded-full font-semibold text-xs uppercase tracking-wider shadow-lg hover:brightness-105 transition-all cursor-pointer"
                      style={{ background: theme.ctaGradient, color: theme.ctaTextColor }}
                    >
                      Download Receipt
                    </button>

                    <Link
                      href="/bookings"
                      data-testid="view-my-bookings-btn"
                      className="px-6 py-3.5 rounded-full bg-white/[0.10] hover:bg-white/[0.18] border border-white/25 text-xs font-mono uppercase text-[#FFFDFE]"
                    >
                      View My Bookings →
                    </Link>

                    <Link
                      href={`/bookings/${encodeURIComponent(savedBooking.id)}${
                        savedAccessToken ? `?token=${encodeURIComponent(savedAccessToken)}` : ""
                      }`}
                      className="px-5 py-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/25 text-xs font-mono uppercase text-[#FFD1E3]"
                    >
                      Open Booking Dossier
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
