"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  formatINR,
  type OptionalAddon,
  type PackagePublishStatus,
  type TravelPackage,
} from "@/lib/booking-types";
import type { DestinationRecord, ItineraryDay } from "@/lib/types";
import ItineraryDayCard from "./ItineraryDayCard";

interface DepartureDraft {
  id?: string;
  departure_date: string;
  return_date: string;
  total_slots: number;
  booked_slots: number;
  is_available: boolean;
}

interface PackageEditorFormProps {
  mode: "create" | "edit";
  initialPackage?: TravelPackage | null;
  destinations: DestinationRecord[];
  onUnauthorized: () => void;
}

function futureDate(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function PackageEditorForm({
  mode,
  initialPackage,
  destinations,
  onUnauthorized,
}: PackageEditorFormProps) {
  const router = useRouter();

  const [title, setTitle] = useState(initialPackage?.title || "");
  const [slug, setSlug] = useState(initialPackage?.slug || "");
  const [destinationId, setDestinationId] = useState(
    initialPackage?.destination_id || destinations[0]?.id || "taj-mahal"
  );
  const [subtitle, setSubtitle] = useState(initialPackage?.subtitle || "");
  const [summary, setSummary] = useState(initialPackage?.summary || "");
  const [durationDays, setDurationDays] = useState(initialPackage?.duration_days ?? 3);
  const [durationNights, setDurationNights] = useState(initialPackage?.duration_nights ?? 2);
  const [pricePerPerson, setPricePerPerson] = useState(
    initialPackage?.price_per_person ?? 35000
  );
  const [maxGuests, setMaxGuests] = useState(
    initialPackage?.max_guests_per_booking ?? 8
  );
  const [taxRatePercent, setTaxRatePercent] = useState(
    initialPackage?.tax_rate_percent ?? 5
  );
  const [discountThreshold, setDiscountThreshold] = useState(
    initialPackage?.group_discount_threshold ?? 4
  );
  const [discountPercent, setDiscountPercent] = useState(
    initialPackage?.group_discount_percent ?? 5
  );
  const [publishStatus, setPublishStatus] = useState<PackagePublishStatus>(
    initialPackage?.publish_status || "draft"
  );

  const [imageUrl, setImageUrl] = useState(
    initialPackage?.image_url || destinations[0]?.image_url || "/destinations/dolomites.jpg"
  );
  const [galleryImages, setGalleryImages] = useState<string[]>(
    initialPackage?.gallery_images?.length
      ? initialPackage.gallery_images
      : initialPackage?.image_url
        ? [initialPackage.image_url]
        : []
  );
  const [newGalleryUrl, setNewGalleryUrl] = useState("");

  const [accommodationDetails, setAccommodationDetails] = useState(
    initialPackage?.accommodation_details || ""
  );
  const [transportationDetails, setTransportationDetails] = useState(
    initialPackage?.transportation_details || ""
  );
  const [cancellationPolicy, setCancellationPolicy] = useState(
    initialPackage?.cancellation_policy || ""
  );

  const [inclusionsText, setInclusionsText] = useState(
    (initialPackage?.inclusions || []).join("\n")
  );
  const [exclusionsText, setExclusionsText] = useState(
    (initialPackage?.exclusions || []).join("\n")
  );

  const [addons, setAddons] = useState<OptionalAddon[]>(
    initialPackage?.optional_addons || []
  );

  const [itinerary, setItinerary] = useState<ItineraryDay[]>(
    initialPackage?.itinerary?.length
      ? initialPackage.itinerary
      : [
          {
            day: 1,
            title: "Arrival & First Light",
            timeOfDay: "Afternoon → Dusk",
            timeLabel: "Afternoon → Dusk",
            image: initialPackage?.image_url || "/destinations/dolomites.jpg",
            activities: [
              "Private arrival welcome transfer and boutique check-in.",
              "Sunset orientation walk across scenic viewpoints.",
            ],
            activity: "Private arrival welcome transfer and sunset orientation walk.",
            atmosphere: "Warm golden hour twilight",
            photoTip: "Keep a wide lens ready 30 minutes before sunset.",
          },
        ]
  );

  const [departures, setDepartures] = useState<DepartureDraft[]>(
    initialPackage?.departures?.length
      ? initialPackage.departures.map((d) => ({ ...d }))
      : [
          {
            departure_date: futureDate(14),
            return_date: futureDate(16),
            total_slots: 10,
            booked_slots: 0,
            is_available: true,
          },
        ]
  );

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  const selectedDestinationObj = destinations.find((d) => d.id === destinationId);

  const uploadImageFile = async (
    file: File,
    folder: "packages" | "itinerary",
    onUploaded: (url: string) => void
  ) => {
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", folder);
      const res = await fetch("/api/owner/upload", { method: "POST", body: fd });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Image upload failed.");
        return;
      }
      onUploaded(json.url);
    } catch {
      setError("Network error uploading image.");
    } finally {
      setUploading(false);
    }
  };

  // Day-wise itinerary helpers
  const addItineraryDay = () => {
    const nextNum = itinerary.length + 1;
    setItinerary([
      ...itinerary,
      {
        day: nextNum,
        title: `Day ${nextNum} Exploration`,
        timeOfDay: "Morning → Sunset",
        timeLabel: "Morning → Sunset",
        image: imageUrl,
        activities: ["Guided scenic exploration and local cultural highlight."],
        activity: "Guided scenic exploration and local cultural highlight.",
        atmosphere: "",
        photoTip: "",
      },
    ]);
  };

  const updateDay = (idx: number, patch: Partial<ItineraryDay>) => {
    setItinerary((prev) =>
      prev.map((d, i) => (i === idx ? { ...d, ...patch } : d))
    );
  };

  const addDepartureRow = () => {
    setDepartures([
      ...departures,
      {
        departure_date: futureDate(30 + departures.length * 14),
        return_date: futureDate(30 + departures.length * 14 + Math.max(1, durationNights)),
        total_slots: 8,
        booked_slots: 0,
        is_available: true,
      },
    ]);
  };

  const addOptionalAddon = () => {
    setAddons([
      ...addons,
      {
        id: `addon-${Date.now()}-${addons.length + 1}`,
        name: "",
        description: "",
        price: 5000,
        pricingMode: "per_booking",
      },
    ]);
  };

  const handleSubmit = async (targetStatus?: PackagePublishStatus) => {
    setSaving(true);
    setError(null);
    setStatusMsg(null);

    const statusToSave = targetStatus ?? publishStatus;

    const payload = {
      title,
      slug: slug || undefined,
      destination_id: destinationId,
      subtitle,
      summary,
      duration_days: Number(durationDays),
      duration_nights: Number(durationNights),
      price_per_person: Number(pricePerPerson),
      max_guests_per_booking: Number(maxGuests),
      tax_rate_percent: Number(taxRatePercent),
      group_discount_threshold: Number(discountThreshold),
      group_discount_percent: Number(discountPercent),
      image_url: imageUrl,
      gallery_images: galleryImages.length > 0 ? galleryImages : [imageUrl],
      accommodation_details: accommodationDetails,
      transportation_details: transportationDetails,
      cancellation_policy: cancellationPolicy,
      inclusions: inclusionsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      exclusions: exclusionsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      optional_addons: addons,
      itinerary: itinerary.map((d, i) => ({ ...d, day: i + 1 })),
      departures,
      publish_status: statusToSave,
    };

    try {
      const endpoint =
        mode === "edit" && initialPackage
          ? `/api/owner/packages/${encodeURIComponent(initialPackage.id)}`
          : "/api/owner/packages";
      const method = mode === "edit" ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to save travel package.");
        setSaving(false);
        return;
      }

      const savedPkg = json.pkg as TravelPackage;
      setPublishStatus(savedPkg.publish_status);
      setSlug(savedPkg.slug);
      setStatusMsg(
        `Package "${savedPkg.title}" saved (${savedPkg.publish_status.toUpperCase()}).`
      );
      if (mode === "create") {
        router.push(`/owner/packages/${encodeURIComponent(savedPkg.id)}`);
      }
    } catch {
      setError("Network error saving travel package.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/owner/packages"
            className="text-xs font-mono uppercase tracking-wider text-[#E8CBD8] hover:text-[#FF9FC7]"
          >
            ← Back to Packages
          </Link>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFFDFE] mt-1">
            {mode === "create" ? "Create Travel Package" : `Edit: ${title || initialPackage?.title}`}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowPreviewModal(true)}
            className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-xs font-mono uppercase text-[#FFD1E3]"
          >
            Live Preview
          </button>
          {mode === "edit" && slug && (
            <Link
              href={`/packages/${encodeURIComponent(slug)}?preview=1`}
              target="_blank"
              className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-xs font-mono uppercase text-[#E8CBD8]"
            >
              Customer View ↗
            </Link>
          )}
          <button
            type="button"
            disabled={saving || uploading}
            onClick={() => void handleSubmit("draft")}
            className="px-4 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-xs font-mono uppercase text-[#FFFDFE]"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={saving || uploading}
            onClick={() => void handleSubmit("published")}
            id="btn-save-publish-package"
            className="btn-tripora-cta !py-2.5 !px-5 !text-xs"
          >
            {saving ? "Saving..." : "Save & Publish →"}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-4 rounded-2xl bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-xs font-mono text-[#FFD1E3]">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="p-4 rounded-2xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3]" role="alert">
          {error}
        </div>
      )}

      {/* 1. Core Details & Destination */}
      <section className="bento-card-glass p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
          <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
            1. Package Identity &amp; Publishing Status
          </h2>
          <select
            value={publishStatus}
            onChange={(e) => setPublishStatus(e.target.value as PackagePublishStatus)}
            aria-label="Package publish status"
            className="rounded-full bg-black/50 border border-[#FF9FC7]/45 px-4 py-1.5 text-xs font-mono uppercase text-[#FFD1E3]"
          >
            <option value="draft" className="bg-[#1c0f1e]">Status: Draft</option>
            <option value="published" className="bg-[#1c0f1e]">Status: Published</option>
            <option value="unpublished" className="bg-[#1c0f1e]">Status: Unpublished</option>
            <option value="archived" className="bg-[#1c0f1e]">Status: Archived</option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="sm:col-span-2">
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              Package Name *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Royal Sunrise & Moonlight Agra Odyssey"
              className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-2.5 text-sm text-[#FFFDFE]"
            />
          </div>

          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              Destination *
            </label>
            <select
              value={destinationId}
              onChange={(e) => setDestinationId(e.target.value)}
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE]"
            >
              {destinations.map((d) => (
                <option key={d.id} value={d.id} className="bg-[#1c0f1e]">
                  {d.name} ({d.region})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              URL Slug (Optional)
            </label>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="auto-generated-from-title"
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-xs text-[#FFFDFE] font-mono"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              Subtitle / Highlights
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Private dawn sanctuary access, boutique suite & guided heritage walks"
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              Short Description *
            </label>
            <textarea
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Cinematic journey overview displayed on customer package cards and detail pages..."
              className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-2.5 text-sm text-[#FFFDFE]"
            />
          </div>
        </div>
      </section>

      {/* 2. Cover Image & Gallery */}
      <section className="bento-card-glass p-6 sm:p-7 space-y-4">
        <h2 className="font-display font-bold text-xl text-[#FFFDFE] pb-3 border-b border-white/10">
          2. Cover Image &amp; Gallery Photographs
        </h2>

        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center text-xs">
          <input
            type="text"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="Cover image URL (/destinations/... or uploaded path)"
            className="flex-1 w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE] font-mono"
          />
          <label className="px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-[#FF9FC7]/40 font-mono uppercase text-[#FFD1E3] cursor-pointer whitespace-nowrap">
            {uploading ? "Uploading..." : "Upload Cover Photo"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void uploadImageFile(file, "packages", (url) => {
                    setImageUrl(url);
                    setGalleryImages((prev) => (prev.includes(url) ? prev : [url, ...prev]));
                  });
                }
              }}
            />
          </label>
        </div>

        <div className="space-y-2 text-xs">
          <label className="block font-mono uppercase text-[#E8CBD8]">
            Gallery Images ({galleryImages.length})
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newGalleryUrl}
              onChange={(e) => setNewGalleryUrl(e.target.value)}
              placeholder="Paste extra gallery image path or upload..."
              className="flex-1 rounded-xl bg-black/50 border border-white/20 px-3.5 py-2 text-[#FFFDFE] font-mono"
            />
            <button
              type="button"
              onClick={() => {
                const trimmed = newGalleryUrl.trim();
                if (!trimmed) return;
                setGalleryImages([...galleryImages, trimmed]);
                setNewGalleryUrl("");
              }}
              className="px-4 py-2 rounded-xl bg-white/[0.08] border border-white/20 font-mono uppercase text-[#FFD1E3]"
            >
              + Add URL
            </button>
            <label className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-[#FF9FC7]/40 font-mono uppercase text-[#FFD1E3] cursor-pointer whitespace-nowrap">
              + Upload Gallery Photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void uploadImageFile(file, "packages", (url) =>
                      setGalleryImages((prev) => [...prev, url])
                    );
                  }
                }}
              />
            </label>
          </div>
          {galleryImages.length > 0 && (
            <div className="flex flex-wrap gap-3 pt-2">
              {galleryImages.map((img, i) => (
                <div
                  key={i}
                  className="relative w-24 h-20 rounded-xl overflow-hidden border border-white/15 bg-black/40 group"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img} alt={`Gallery ${i + 1}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() =>
                      setGalleryImages(galleryImages.filter((_, idx) => idx !== i))
                    }
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-[10px] text-white flex items-center justify-center"
                    aria-label="Remove gallery photo"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3. Pricing, Duration, Taxes, Discounts & Add-ons */}
      <section className="bento-card-glass p-6 sm:p-7 space-y-5">
        <h2 className="font-display font-bold text-xl text-[#FFFDFE] pb-3 border-b border-white/10">
          3. Pricing (INR ₹), Duration &amp; Optional Services
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">Days *</label>
            <input
              type="number"
              min={1}
              max={60}
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value) || 1)}
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-[#FFFDFE] font-mono"
            />
          </div>
          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">Nights *</label>
            <input
              type="number"
              min={0}
              max={60}
              value={durationNights}
              onChange={(e) => setDurationNights(Number(e.target.value) || 0)}
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-[#FFFDFE] font-mono"
            />
          </div>
          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              Price / Person (₹) *
            </label>
            <input
              type="number"
              min={0}
              value={pricePerPerson}
              onChange={(e) => setPricePerPerson(Number(e.target.value) || 0)}
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-[#FFD1E3] font-mono font-bold"
              id="input-package-price"
            />
          </div>
          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">Max Capacity</label>
            <input
              type="number"
              min={1}
              max={50}
              value={maxGuests}
              onChange={(e) => setMaxGuests(Number(e.target.value) || 1)}
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-[#FFFDFE] font-mono"
            />
          </div>
          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">GST Tax (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              step="0.5"
              value={taxRatePercent}
              onChange={(e) => setTaxRatePercent(Number(e.target.value) || 0)}
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-[#FFFDFE] font-mono"
            />
          </div>
          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              Group Discount ({discountThreshold}+) %
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                min={2}
                max={20}
                value={discountThreshold}
                onChange={(e) => setDiscountThreshold(Number(e.target.value) || 4)}
                className="w-full rounded-xl bg-black/50 border border-white/20 px-2 py-2.5 text-[#FFFDFE] font-mono"
                title="Minimum travellers for group discount"
              />
              <input
                type="number"
                min={0}
                max={80}
                value={discountPercent}
                onChange={(e) => setDiscountPercent(Number(e.target.value) || 0)}
                className="w-full rounded-xl bg-black/50 border border-white/20 px-2 py-2.5 text-[#FFFDFE] font-mono"
                title="Discount percentage"
              />
            </div>
          </div>
        </div>

        {/* Additional Services / Add-ons */}
        <div className="space-y-3 pt-3 border-t border-white/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase text-[#FF9FC7]">
              Additional Services / Upgrades ({addons.length})
            </span>
            <button
              type="button"
              onClick={addOptionalAddon}
              className="px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-mono uppercase text-[#FFD1E3]"
            >
              + Add Service
            </button>
          </div>

          {addons.map((addon, idx) => (
            <div
              key={addon.id}
              className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end text-xs"
            >
              <div className="sm:col-span-4">
                <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
                  Service Name
                </label>
                <input
                  type="text"
                  value={addon.name}
                  onChange={(e) =>
                    setAddons(addons.map((a, i) => (i === idx ? { ...a, name: e.target.value } : a)))
                  }
                  placeholder="Private Photographer"
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2 text-[#FFFDFE]"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={addon.description}
                  onChange={(e) =>
                    setAddons(
                      addons.map((a, i) => (i === idx ? { ...a, description: e.target.value } : a))
                    )
                  }
                  placeholder="2-hour private dawn photo shoot"
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2 text-[#FFFDFE]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
                  Price (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={addon.price}
                  onChange={(e) =>
                    setAddons(
                      addons.map((a, i) =>
                        i === idx ? { ...a, price: Number(e.target.value) || 0 } : a
                      )
                    )
                  }
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2 text-[#FFFDFE] font-mono"
                />
              </div>
              <div className="sm:col-span-2 flex gap-1.5">
                <select
                  value={addon.pricingMode}
                  onChange={(e) =>
                    setAddons(
                      addons.map((a, i) =>
                        i === idx
                          ? {
                              ...a,
                              pricingMode: e.target.value === "per_person" ? "per_person" : "per_booking",
                            }
                          : a
                      )
                    )
                  }
                  className="flex-1 rounded-xl bg-black/50 border border-white/20 px-2 py-2 text-[11px] text-[#FFFDFE]"
                >
                  <option value="per_booking" className="bg-[#1c0f1e]">Flat</option>
                  <option value="per_person" className="bg-[#1c0f1e]">/Guest</option>
                </select>
                <button
                  type="button"
                  onClick={() => setAddons(addons.filter((_, i) => i !== idx))}
                  className="px-2.5 py-2 rounded-xl bg-[#FF6FAE]/20 text-[#FFD1E3]"
                  aria-label="Remove service"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Accommodation, Transport, Inclusions, Exclusions & Cancellation */}
      <section className="bento-card-glass p-6 sm:p-7 space-y-5">
        <h2 className="font-display font-bold text-xl text-[#FFFDFE] pb-3 border-b border-white/10">
          4. Logistics, Inclusions &amp; Cancellation Policy
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              Accommodation Details
            </label>
            <textarea
              rows={3}
              value={accommodationDetails}
              onChange={(e) => setAccommodationDetails(e.target.value)}
              placeholder="Boutique ryokan or 5-star heritage hotel stay details..."
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE]"
            />
          </div>
          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              Transportation Details
            </label>
            <textarea
              rows={3}
              value={transportationDetails}
              onChange={(e) => setTransportationDetails(e.target.value)}
              placeholder="Private chauffeured SUV, station transfers, boats..."
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE]"
            />
          </div>
          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              Cancellation Policy
            </label>
            <textarea
              rows={3}
              value={cancellationPolicy}
              onChange={(e) => setCancellationPolicy(e.target.value)}
              placeholder="Full refund 14+ days prior; 50% refund 7-13 days prior..."
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-mono uppercase text-[#FFD1E3] mb-1">
              Included Services (One per line)
            </label>
            <textarea
              rows={4}
              value={inclusionsText}
              onChange={(e) => setInclusionsText(e.target.value)}
              placeholder={"Luxury stay with daily breakfast\nPrivate transfers\nMonument entry passes"}
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE]"
            />
          </div>
          <div>
            <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
              Excluded Services (One per line)
            </label>
            <textarea
              rows={4}
              value={exclusionsText}
              onChange={(e) => setExclusionsText(e.target.value)}
              placeholder={"International airfare\nVisa fees & travel insurance"}
              className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE]"
            />
          </div>
        </div>
      </section>

      {/* 5. Day-Wise Itinerary Editor */}
      <section className="bento-card-glass p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
              STRUCTURED JOURNEY TIMELINE
            </span>
            <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
              5. Day-Wise Itinerary Editor ({itinerary.length} Days)
            </h2>
          </div>
          <button
            type="button"
            onClick={addItineraryDay}
            id="btn-add-itinerary-day"
            className="px-4 py-2 rounded-full bg-[#FF9FC7]/20 hover:bg-[#FF9FC7]/35 border border-[#FF9FC7]/50 text-xs font-mono uppercase text-[#FFFDFE]"
          >
            + Add Itinerary Day
          </button>
        </div>

        <div className="space-y-5">
          {itinerary.map((day, idx) => (
            <div
              key={idx}
              className="p-5 rounded-2xl bg-white/[0.03] border border-white/15 space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold uppercase text-[#FF9FC7]">
                  DAY {String(idx + 1).padStart(2, "0")}
                </span>
                {itinerary.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setItinerary(itinerary.filter((_, i) => i !== idx))}
                    className="text-xs font-mono text-[#FF6FAE] hover:text-[#FFD1E3]"
                  >
                    Remove Day
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                    Day Title *
                  </label>
                  <input
                    type="text"
                    value={day.title}
                    onChange={(e) => updateDay(idx, { title: e.target.value })}
                    className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2 text-[#FFFDFE]"
                  />
                </div>
                <div>
                  <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                    Time Label (e.g. Sunrise → Twilight)
                  </label>
                  <input
                    type="text"
                    value={day.timeLabel || day.timeOfDay}
                    onChange={(e) =>
                      updateDay(idx, { timeLabel: e.target.value, timeOfDay: e.target.value })
                    }
                    className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2 text-[#FFFDFE]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                    Day Photograph URL or Upload
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={day.image || ""}
                      onChange={(e) => updateDay(idx, { image: e.target.value })}
                      className="flex-1 rounded-xl bg-black/50 border border-white/20 px-3.5 py-2 text-[#FFFDFE] font-mono"
                    />
                    <label className="px-3.5 py-2 rounded-xl bg-white/[0.08] border border-white/20 font-mono uppercase text-[#FFD1E3] cursor-pointer whitespace-nowrap">
                      Upload Day Photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void uploadImageFile(file, "itinerary", (url) =>
                              updateDay(idx, { image: url })
                            );
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                    Activity Bullet Points (One activity per line)
                  </label>
                  <textarea
                    rows={3}
                    value={(day.activities || (day.activity ? [day.activity] : [])).join("\n")}
                    onChange={(e) => {
                      const lines = e.target.value.split("\n");
                      updateDay(idx, {
                        activities: lines,
                        activity: lines.filter(Boolean).join(" "),
                      });
                    }}
                    className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2 text-[#FFFDFE]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                    Photography Tip (Optional)
                  </label>
                  <input
                    type="text"
                    value={day.photoTip}
                    onChange={(e) => updateDay(idx, { photoTip: e.target.value })}
                    placeholder="Frame reflections along the west terrace during golden hour..."
                    className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2 text-[#FFFDFE]"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Departure Availability & Slot Capacity */}
      <section className="bento-card-glass p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
              INVENTORY &amp; CAPACITY CONTROL
            </span>
            <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
              6. Available Travel Dates ({departures.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={addDepartureRow}
            id="btn-add-departure-date"
            className="px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-[#FF9FC7]/40 text-xs font-mono uppercase text-[#FFD1E3]"
          >
            + Add Travel Date
          </button>
        </div>

        <div className="space-y-3">
          {departures.map((dep, idx) => (
            <div
              key={idx}
              className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end text-xs"
            >
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
                  Departure Date
                </label>
                <input
                  type="date"
                  value={dep.departure_date}
                  onChange={(e) =>
                    setDepartures(
                      departures.map((d, i) =>
                        i === idx ? { ...d, departure_date: e.target.value } : d
                      )
                    )
                  }
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2 text-[#FFFDFE] font-mono"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
                  Return Date
                </label>
                <input
                  type="date"
                  min={dep.departure_date}
                  value={dep.return_date}
                  onChange={(e) =>
                    setDepartures(
                      departures.map((d, i) =>
                        i === idx ? { ...d, return_date: e.target.value } : d
                      )
                    )
                  }
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2 text-[#FFFDFE] font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
                  Capacity (Booked: {dep.booked_slots})
                </label>
                <input
                  type="number"
                  min={Math.max(1, dep.booked_slots)}
                  max={200}
                  value={dep.total_slots}
                  onChange={(e) =>
                    setDepartures(
                      departures.map((d, i) =>
                        i === idx ? { ...d, total_slots: Number(e.target.value) || 1 } : d
                      )
                    )
                  }
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2 text-[#FFFDFE] font-mono"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="flex items-center gap-2 cursor-pointer py-2 text-xs text-[#FFFDFE]">
                  <input
                    type="checkbox"
                    checked={dep.is_available}
                    onChange={(e) =>
                      setDepartures(
                        departures.map((d, i) =>
                          i === idx ? { ...d, is_available: e.target.checked } : d
                        )
                      )
                    }
                  />
                  <span>{dep.is_available ? "Available for Booking" : "Marked Unavailable"}</span>
                </label>
              </div>
              <div className="sm:col-span-1 flex justify-end">
                {dep.booked_slots === 0 && departures.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setDepartures(departures.filter((_, i) => i !== idx))}
                    className="px-2.5 py-2 rounded-xl bg-[#FF6FAE]/20 text-[#FFD1E3]"
                    aria-label="Remove departure date"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom Save Bar */}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={() => setShowPreviewModal(true)}
          className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-xs font-mono uppercase text-[#FFD1E3]"
        >
          Preview Before Publishing
        </button>
        <button
          type="button"
          disabled={saving || uploading}
          onClick={() => void handleSubmit(publishStatus)}
          className="px-5 py-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-xs font-mono uppercase text-[#FFFDFE]"
        >
          Save Current Status ({publishStatus})
        </button>
        <button
          type="button"
          disabled={saving || uploading}
          onClick={() => void handleSubmit("published")}
          className="btn-tripora-cta !py-3 !px-6 !text-xs"
        >
          {saving ? "Saving..." : "Publish Package →"}
        </button>
      </div>

      {/* Live Pre-Publish Owner Preview Modal */}
      {showPreviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-2xl"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto custom-scrollbar rounded-3xl bg-[#1a0e1d] border border-[#FFD1E3]/35 p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                  PRE-PUBLISH PREVIEW • {publishStatus.toUpperCase()}
                </span>
                <h3 className="font-display font-bold text-2xl text-[#FFFDFE] mt-1">
                  {title || "Untitled Package"}
                </h3>
                <p className="text-xs font-mono text-[#E8CBD8]/80">
                  {selectedDestinationObj?.name} • {durationDays}D / {durationNights}N •{" "}
                  {formatINR(pricePerPerson)} / person (+{taxRatePercent}% GST)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            <div className="relative h-56 w-full rounded-2xl overflow-hidden border border-white/15">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl} alt={title} className="w-full h-full object-cover" />
            </div>

            <p className="text-sm text-[#E8CBD8]/90 leading-relaxed">{summary}</p>

            <div className="space-y-3">
              <h4 className="font-display font-bold text-lg text-[#FFD1E3]">
                Itinerary Preview
              </h4>
              {itinerary.map((day, idx) => (
                <ItineraryDayCard
                  key={idx}
                  destinationId={destinationId}
                  destinationName={selectedDestinationObj?.name || destinationId}
                  day={{ ...day, day: idx + 1 }}
                  compact
                />
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="btn-tripora-cta !py-2.5 !px-5 !text-xs"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
