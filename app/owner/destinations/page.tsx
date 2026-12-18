"use client";

import React, { useEffect, useState } from "react";
import type { DestinationRecord } from "@/lib/types";
import OwnerPortalShell from "../../components/OwnerPortalShell";

interface DestFormState {
  id: string;
  name: string;
  region: string;
  location: string;
  description: string;
  coordinates: string;
  elevation: string;
  season: string;
  category: string;
  image_url: string;
  attractions: string[];
  is_published: boolean;
  is_visible: boolean;
}

const EMPTY_DEST: DestFormState = {
  id: "",
  name: "",
  region: "",
  location: "",
  description: "",
  coordinates: "",
  elevation: "",
  season: "Autumn Sunset",
  category: "Curated Sanctuary",
  image_url: "/destinations/dolomites.jpg",
  attractions: [],
  is_published: true,
  is_visible: true,
};

function OwnerDestinationsContent({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [destinations, setDestinations] = useState<DestinationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<DestFormState>(EMPTY_DEST);
  const [newAttraction, setNewAttraction] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const reloadDestinations = async () => {
    try {
      const res = await fetch("/api/owner/destinations", { cache: "no-store" });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load destinations");
      setDestinations(Array.isArray(json.destinations) ? json.destinations : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load destinations.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const res = await fetch("/api/owner/destinations", { cache: "no-store" });
        if (res.status === 401) {
          if (active) onUnauthorized();
          return;
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load destinations");
        if (active) setDestinations(Array.isArray(json.destinations) ? json.destinations : []);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load destinations.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [onUnauthorized]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_DEST);
    setNewAttraction("");
    setError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (dest: DestinationRecord) => {
    setEditingId(dest.id);
    setForm({
      id: dest.id,
      name: dest.name,
      region: dest.region,
      location: dest.location || dest.region,
      description: dest.description,
      coordinates: dest.coordinates,
      elevation: dest.elevation,
      season: dest.season,
      category: dest.category || "Curated Sanctuary",
      image_url: dest.image_url,
      attractions: Array.isArray(dest.attractions) ? dest.attractions : [],
      is_published: dest.is_published !== false,
      is_visible: dest.is_visible !== false,
    });
    setNewAttraction("");
    setError(null);
    setIsModalOpen(true);
  };

  const handleImageUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "destinations");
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
      setForm((prev) => ({ ...prev, image_url: json.url }));
    } catch {
      setError("Network error uploading destination image.");
    } finally {
      setUploading(false);
    }
  };

  const handleSaveDestination = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setStatusMsg(null);

    try {
      const url = editingId
        ? `/api/owner/destinations/${encodeURIComponent(editingId)}`
        : "/api/owner/destinations";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not save destination.");
        return;
      }

      setStatusMsg(
        editingId
          ? `Destination "${json.destination.name}" updated.`
          : `Destination "${json.destination.name}" created.`
      );
      setIsModalOpen(false);
      await reloadDestinations();
    } catch {
      setError("Network error saving destination.");
    } finally {
      setSaving(false);
    }
  };

  const toggleFlag = async (
    dest: DestinationRecord,
    field: "is_published" | "is_visible"
  ) => {
    setError(null);
    const current = field === "is_published" ? dest.is_published !== false : dest.is_visible !== false;
    try {
      const res = await fetch(`/api/owner/destinations/${encodeURIComponent(dest.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: !current }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (res.ok) {
        await reloadDestinations();
        setStatusMsg(`Updated ${dest.name} availability.`);
      }
    } catch {
      setError("Unable to toggle destination setting.");
    }
  };

  return (
    <div className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
            CATALOG &amp; GEOGRAPHY
          </span>
          <h1 className="font-display font-extrabold text-3xl text-[#FFFDFE] mt-1">
            Destination Management ({destinations.length})
          </h1>
          <p className="text-xs text-[#E8CBD8]/80 mt-1">
            Published and visible destinations appear across Tripora search, trip planning, and package builders.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          id="btn-new-destination"
          className="btn-tripora-cta !py-2.5 !px-5 !text-xs self-start sm:self-auto"
        >
          + Add Destination
        </button>
      </section>

      {statusMsg && (
        <div className="p-4 rounded-2xl bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-xs font-mono text-[#FFD1E3]">
          {statusMsg}
        </div>
      )}
      {error && !isModalOpen && (
        <div className="p-4 rounded-2xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
          Loading destinations catalog...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {destinations.map((dest) => {
            const published = dest.is_published !== false;
            const visible = dest.is_visible !== false;
            return (
              <article
                key={dest.id}
                className="bento-card-glass overflow-hidden flex flex-col justify-between"
                data-testid={`owner-dest-${dest.id}`}
              >
                <div>
                  <div className="relative h-44 w-full border-b border-white/10 overflow-hidden bg-black/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={dest.image_url}
                      alt={dest.name}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/80 via-transparent to-transparent" />
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                      <span
                        className={`text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full border ${
                          published
                            ? "bg-[#FF9FC7]/25 border-[#FF9FC7] text-[#FFFDFE]"
                            : "bg-black/60 border-white/20 text-[#E8CBD8]"
                        }`}
                      >
                        {published ? "Published" : "Unpublished"}
                      </span>
                      <span className="text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full bg-black/60 border border-white/15 text-[#E8CBD8]">
                        {visible ? "Visible" : "Hidden"}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 space-y-2.5">
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                      {dest.region}
                    </span>
                    <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                      {dest.name}
                    </h2>
                    <p className="text-xs text-[#E8CBD8]/80 line-clamp-2 leading-relaxed">
                      {dest.description}
                    </p>
                    <p className="text-[11px] font-mono text-[#E8CBD8]/70">
                      {dest.coordinates} • {dest.elevation}
                    </p>
                    {dest.attractions && dest.attractions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {dest.attractions.slice(0, 3).map((att, idx) => (
                          <span
                            key={idx}
                            className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.05] border border-white/10 text-[#FFD1E3]"
                          >
                            {att}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void toggleFlag(dest, "is_published")}
                      className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[10px] font-mono uppercase text-[#FFD1E3]"
                    >
                      {published ? "Unpublish" : "Publish"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleFlag(dest, "is_visible")}
                      className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[10px] font-mono uppercase text-[#E8CBD8]"
                    >
                      {visible ? "Hide" : "Show"}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditModal(dest)}
                    className="px-3 py-1 rounded-full bg-[#FF9FC7]/20 hover:bg-[#FF9FC7]/35 border border-[#FF9FC7]/50 text-[11px] font-mono uppercase text-[#FFFDFE]"
                  >
                    Edit →
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Destination Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveDestination}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto custom-scrollbar rounded-3xl bg-[#23121e]/95 border border-[#FFD1E3]/35 p-6 sm:p-8 space-y-5 shadow-[0_25px_70px_rgba(0,0,0,0.95)]"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                  {editingId ? "EDIT DESTINATION" : "NEW DESTINATION"}
                </span>
                <h2 className="font-display font-bold text-2xl text-[#FFFDFE]">
                  {editingId ? form.name : "Create Destination"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3]">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                  Destination Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Udaipur Lakes"
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE]"
                />
              </div>

              <div>
                <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                  Region / Country *
                </label>
                <input
                  type="text"
                  required
                  value={form.region}
                  onChange={(e) => setForm({ ...form, region: e.target.value })}
                  placeholder="e.g. Rajasthan, India"
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE]"
                />
              </div>

              <div>
                <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                  Coordinates
                </label>
                <input
                  type="text"
                  value={form.coordinates}
                  onChange={(e) => setForm({ ...form, coordinates: e.target.value })}
                  placeholder="24°35'N 73°42'E"
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE] font-mono"
                />
              </div>

              <div>
                <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                  Elevation &amp; Best Season
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={form.elevation}
                    onChange={(e) => setForm({ ...form, elevation: e.target.value })}
                    placeholder="598m"
                    className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-sm text-[#FFFDFE] font-mono"
                  />
                  <input
                    type="text"
                    value={form.season}
                    onChange={(e) => setForm({ ...form, season: e.target.value })}
                    placeholder="Winter Dusk"
                    className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-sm text-[#FFFDFE]"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                  Description *
                </label>
                <textarea
                  rows={3}
                  required
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Editorial description highlighted across discovery & package cards..."
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE]"
                />
              </div>

              {/* Destination Photograph Upload */}
              <div className="sm:col-span-2 space-y-2">
                <label className="block font-mono uppercase text-[#E8CBD8]">
                  Destination Photograph (Upload JPEG/PNG/WebP max 5MB, local /path, or Supabase Storage URL)
                </label>
                <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                  <input
                    type="text"
                    value={form.image_url}
                    onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                    placeholder="/destinations/... or Supabase Storage URL"
                    className="flex-1 w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-xs text-[#FFFDFE] font-mono"
                  />
                  <label className="px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-[#FF9FC7]/40 text-xs font-mono uppercase text-[#FFD1E3] cursor-pointer whitespace-nowrap">
                    {uploading ? "Uploading..." : "Upload Image"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleImageUpload(file);
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Attractions */}
              <div className="sm:col-span-2 space-y-2">
                <label className="block font-mono uppercase text-[#E8CBD8]">
                  Key Attractions
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newAttraction}
                    onChange={(e) => setNewAttraction(e.target.value)}
                    placeholder="Add attraction (e.g. City Palace Sunset Boat)"
                    className="flex-1 rounded-xl bg-black/50 border border-white/20 px-3.5 py-2 text-xs text-[#FFFDFE]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = newAttraction.trim();
                      if (!trimmed) return;
                      setForm({ ...form, attractions: [...form.attractions, trimmed] });
                      setNewAttraction("");
                    }}
                    className="px-4 py-2 rounded-xl bg-white/[0.08] border border-white/20 text-xs font-mono uppercase text-[#FFD1E3]"
                  >
                    + Add
                  </button>
                </div>
                {form.attractions.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {form.attractions.map((att, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/15 text-xs text-[#FFD1E3]"
                      >
                        {att}
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              ...form,
                              attractions: form.attractions.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-white/60 hover:text-white"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Publish & Visibility Toggles */}
              <div className="sm:col-span-2 flex flex-wrap gap-5 pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-[#FFFDFE]">
                  <input
                    type="checkbox"
                    checked={form.is_published}
                    onChange={(e) => setForm({ ...form, is_published: e.target.checked })}
                  />
                  <span>Published to Customer Catalog</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-xs text-[#FFFDFE]">
                  <input
                    type="checkbox"
                    checked={form.is_visible}
                    onChange={(e) => setForm({ ...form, is_visible: e.target.checked })}
                  />
                  <span>Visible in Search Results</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-full bg-white/[0.06] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                id="btn-save-destination"
                className="btn-tripora-cta !py-2.5 !px-6 !text-xs"
              >
                {saving ? "Saving..." : editingId ? "Save Changes →" : "Create Destination →"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function OwnerDestinationsPage() {
  return (
    <OwnerPortalShell title="DESTINATION MANAGEMENT" activeNav="destinations">
      {({ onUnauthorized }) => <OwnerDestinationsContent onUnauthorized={onUnauthorized} />}
    </OwnerPortalShell>
  );
}
