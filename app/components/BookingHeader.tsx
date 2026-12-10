"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { DestinationVisualTheme } from "@/lib/booking-themes";
import CustomerAccountMenu from "./CustomerAccountMenu";

interface BookingHeaderProps {
  subtitle: string;
  activeNav?: "packages" | "custom-trips" | "bookings" | "trips" | "profile";
  theme?: DestinationVisualTheme;
}

export default function BookingHeader({ subtitle, activeNav, theme }: BookingHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { key: "packages", label: "Packages", href: "/packages" },
    { key: "custom-trips", label: "Custom Quotes", href: "/custom-trips" },
    { key: "trips", label: "Cart", href: "/trips" },
    { key: "bookings", label: "My Bookings", href: "/bookings" },
  ] as const;

  return (
    <header
      data-testid="booking-navbar"
      className={`relative z-20 w-full transition-colors duration-500 ${
        theme ? "backdrop-blur-xl" : "border-b border-white/10"
      }`}
      style={
        theme
          ? {
              backgroundColor: theme.navBg,
              borderBottom: `1px solid ${theme.navBorder}`,
            }
          : undefined
      }
    >
      <div className="max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 pt-6 pb-5">
      <nav className="flex items-center justify-between gap-4">
        <Link href="/" className="min-h-[36px] flex items-center gap-3 group py-1">
          <span className="font-display font-black text-xl sm:text-2xl tracking-[0.14em] uppercase text-[#FFFDFE] transition-opacity duration-300 group-hover:opacity-85">
            TRIPORA
          </span>
          <span
            className={`hidden lg:inline-block text-[10px] font-mono tracking-widest uppercase pl-2 border-l border-white/20 ${
              theme ? "" : "text-[#FF9FC7]"
            }`}
            style={theme ? { color: theme.accentSoft } : undefined}
          >
            {subtitle}
          </span>
        </Link>

        <div className="hidden md:flex items-center gap-2.5">
          {navItems.map((item) => {
            const isActive = activeNav === item.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                className={`px-3.5 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider border transition-all inline-flex items-center gap-1.5 ${
                  isActive
                    ? theme
                      ? "text-[#FFFDFE] font-semibold"
                      : "bg-[#FF9FC7]/20 border-[#FF9FC7] text-[#FFFDFE] font-semibold shadow-[0_0_15px_rgba(255,159,199,0.2)]"
                    : "bg-white/[0.06] hover:bg-white/[0.14] border-white/15 text-[#F4E6EE] hover:text-white"
                }`}
                style={
                  isActive && theme
                    ? {
                        backgroundColor: theme.navActiveBg,
                        borderColor: theme.navActiveBorder,
                      }
                    : undefined
                }
              >
                {item.key === "trips" && (
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-1.5 6h13M9 21a1 1 0 100-2 1 1 0 000 2zm9 0a1 1 0 100-2 1 1 0 000 2z" />
                  </svg>
                )}
                {item.label}
              </Link>
            );
          })}
          <Link
            href="/"
            className={
              theme
                ? "px-4 py-2 rounded-full font-semibold text-xs ml-1 shadow-md hover:brightness-105 transition-all"
                : "btn-tripora-cta !py-2 !px-4 !text-xs ml-1"
            }
            style={
              theme
                ? {
                    background: theme.ctaGradient,
                    color: theme.ctaTextColor,
                  }
                : undefined
            }
          >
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
        <div
          className="md:hidden mt-4 p-4 rounded-2xl bg-[#23121e]/95 backdrop-blur-2xl border border-[#FFD1E3]/25 flex flex-col gap-2"
          style={
            theme
              ? {
                  backgroundColor: theme.cardBg,
                  borderColor: theme.cardBorder,
                }
              : undefined
          }
        >
          {navItems.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`px-3 py-2 rounded-xl text-xs font-mono uppercase tracking-wider inline-flex items-center gap-2 ${
                activeNav === item.key
                  ? "bg-[#FF9FC7]/20 text-[#FFFDFE] border border-[#FF9FC7]/50"
                  : "text-[#E8CBD8] hover:bg-white/5"
              }`}
              style={
                activeNav === item.key && theme
                  ? {
                      backgroundColor: theme.navActiveBg,
                      borderColor: theme.navActiveBorder,
                    }
                  : undefined
              }
            >
              {item.key === "trips" && (
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-1.5 6h13M9 21a1 1 0 100-2 1 1 0 000 2zm9 0a1 1 0 100-2 1 1 0 000 2z" />
                </svg>
              )}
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
            style={
              theme
                ? {
                    background: theme.ctaGradient,
                    color: theme.ctaTextColor,
                  }
                : undefined
            }
          >
            ← Back to Tripora
          </Link>
        </div>
      )}
      </div>
    </header>
  );
}
