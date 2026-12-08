"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BookingHeader from "../components/BookingHeader";
import type { PublicCustomerUser } from "@/lib/customer-auth";

export default function CustomerProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicCustomerUser | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      try {
        const res = await fetch("/api/auth/profile", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/login?redirect=/profile");
          return;
        }
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Unable to load profile.");
        }
        if (active && json.user) {
          const u = json.user as PublicCustomerUser;
          setUser(u);
          setFullName(u.fullName || "");
          setPhone(u.phone || "");
        }
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load profile.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadProfile();
    return () => {
      active = false;
    };
  }, [router]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Unable to update profile.");
        return;
      }
      setUser(json.user as PublicCustomerUser);
      setStatusMsg("Your traveller profile has been updated.");
    } catch {
      setErrorMsg("Network error updating profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Redirect even on transient errors
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(217,199,242,0.06)_0%,transparent_70%)] rounded-full pointer-events-none" />

      <BookingHeader subtitle="TRAVELLER PROFILE" activeNav="profile" />

      <div className="relative z-10 max-w-4xl mx-auto px-6 sm:px-10 py-12 space-y-8">
        {loading ? (
          <div className="bento-card-glass p-10 text-center text-xs font-mono text-[#E8CBD8]">
            Loading your Tripora profile...
          </div>
        ) : !user ? (
          <div className="bento-card-glass p-10 text-center space-y-4">
            <p className="text-sm text-[#FFD1E3]">{errorMsg || "Authentication required."}</p>
            <Link href="/login?redirect=/profile" className="btn-tripora-cta inline-flex !py-2.5 !px-6 !text-xs">
              Sign In to Tripora
            </Link>
          </div>
        ) : (
          <section
            data-testid="customer-profile-card"
            className="bento-card-glass p-7 sm:p-10 space-y-7"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-6">
              <div className="space-y-1.5">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                  TRIPORA ACCOUNT • {user.authProvider === "google" ? "GOOGLE OAUTH" : "EMAIL ACCOUNT"}
                </span>
                <h1 className="font-display font-extrabold text-3xl text-[#FFFDFE]">
                  {user.fullName}
                </h1>
                <p className="text-xs font-mono text-[#E8CBD8]/80">{user.email}</p>
              </div>

              <button
                type="button"
                data-testid="profile-logout-btn"
                disabled={loggingOut}
                onClick={handleLogout}
                className="px-5 py-2.5 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-300/40 text-xs font-mono uppercase tracking-wider text-rose-100 transition-colors cursor-pointer self-start sm:self-auto"
              >
                {loggingOut ? "Signing Out..." : "Sign Out →"}
              </button>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}
            {statusMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-xs text-emerald-200">
                {statusMsg}
              </div>
            )}

            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-mono uppercase text-[#FF9FC7]">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-mono uppercase text-[#FF9FC7]">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98220 01122"
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE]"
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-4 pt-2">
                <div className="flex flex-wrap gap-3">
                  <Link
                    href="/bookings"
                    className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#FFD1E3]"
                  >
                    View My Bookings
                  </Link>
                  <Link
                    href="/trips"
                    className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
                  >
                    Saved Trips
                  </Link>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="btn-tripora-cta !py-3 !px-6 !text-xs cursor-pointer"
                >
                  {saving ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}
