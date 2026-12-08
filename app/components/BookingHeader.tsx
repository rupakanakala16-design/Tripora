"use client";

import React, { useState } from "react";
import Link from "next/link";
import CustomerAccountMenu from "./CustomerAccountMenu";

interface BookingHeaderProps {
  subtitle: string;
  activeNav?: "packages" | "custom-trips" | "bookings" | "trips" | "profile";
}

export default function BookingHeader({ subtitle, activeNav }: BookingHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { key: "packages", label: "Packages", href: "/packages" },
    { key: "custom-trips", label: "Custom Quotes", href: "/custom-trips" },
    { key: "trips", label: "My Trips", href: "/trips" },
    { key: "bookings", label: "My Bookings", href: "/bookings" },
  ] as const;

  return (
    <header className="relative z-20 w-full max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 pt-7 pb-6 border-b border-white/10">
      <nav className="flex items-center justify-between gap-4">
        <Link href="/" className="min-h-[36px] flex items-center gap-3 group py-1">
          <span className="font-display font-black text-xl sm:text-2xl tracking-[0.14em] uppercase text-[#FFFDFE] transition-opacity duration-300 group-hover:opacity-85">
            TRIPORA
          </span>
          <span className="hidden lg:inline-block text-[10px] font-mono text-[#FF9FC7] tracking-widest uppercase pl-2 border-l border-white/20">
            {subtitle}
          </span>
        </Link>

        <div className="hidden md:flex items-center gap-2.5">
          {navItems.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className={`px-3.5 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider border transition-all ${
                activeNav === item.key
                  ? "bg-[#FF9FC7]/20 border-[#FF9FC7] text-[#FFFDFE] font-semibold shadow-[0_0_15px_rgba(255,159,199,0.2)]"
                  : "bg-white/[0.04] hover:bg-white/[0.1] border-white/10 text-[#E8CBD8] hover:text-white"
              }`}
            >
              {item.label}
            </Link>
          ))}
          <Link href="/" className="btn-tripora-cta !py-2 !px-4 !text-xs ml-1">
            ← Home
          </Link>
          <CustomerAccountMenu compact />
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="md:hidden p-2 rounded-lg bg-white/10 border border-white/15 text-[#FFF5FA]"
          aria-label="Toggle booking navigation"
          aria-expanded={mobileOpen}
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            {mobileOpen ? (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M6 18L18 6M6 6l12 12" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 7h16M4 12h16M4 17h16" />
            )}
          </svg>
        </button>
      </nav>

      {mobileOpen && (
        <div className="md:hidden mt-4 p-4 rounded-2xl bg-[#23121e]/95 backdrop-blur-2xl border border-[#FFD1E3]/25 flex flex-col gap-2">
          {navItems.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`px-3 py-2 rounded-xl text-xs font-mono uppercase tracking-wider ${
                activeNav === item.key
                  ? "bg-[#FF9FC7]/20 text-[#FFFDFE] border border-[#FF9FC7]/50"
                  : "text-[#E8CBD8] hover:bg-white/5"
              }`}
            >
              {item.label}
            </Link>
          ))}
          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
            <CustomerAccountMenu compact onAction={() => setMobileOpen(false)} />
          </div>
          <Link
            href="/"
            onClick={() => setMobileOpen(false)}
            className="btn-tripora-cta w-full justify-center mt-1 !py-2.5 !text-xs"
          >
            ← Back to Tripora
          </Link>
        </div>
      )}
    </header>
  );
}
