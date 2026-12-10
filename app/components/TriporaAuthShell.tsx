"use client";

import React, { Suspense } from "react";
import Image from "next/image";

interface TriporaAuthShellProps {
  children: React.ReactNode;
  loadingLabel?: string;
}

export function GoogleOAuthButton({
  loading,
  disabled,
  onClick,
  label = "Continue with Google",
  testId = "google-login-btn",
}: {
  loading: boolean;
  disabled?: boolean;
  onClick: () => void;
  label?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      disabled={disabled || loading}
      onClick={onClick}
      className="w-full flex items-center justify-center gap-3 rounded-2xl py-3.5 px-5 bg-[#FFFFFF] hover:bg-[#F5FEFD] border border-[#16B8B0]/40 hover:border-[#16B8B0] text-[#263238] font-semibold text-sm shadow-[0_2px_10px_rgba(8,127,131,0.06)] hover:shadow-[0_8px_20px_rgba(22,184,176,0.16)] transition-all duration-200 active:scale-[0.99] disabled:opacity-65 cursor-pointer"
    >
      <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
      <span>{loading ? "Connecting to Google..." : label}</span>
    </button>
  );
}

export default function TriporaAuthShell({
  children,
  loadingLabel = "Loading Tripora login...",
}: TriporaAuthShellProps) {
  return (
    <main className="relative min-h-screen w-full overflow-hidden flex flex-col justify-between m-0 font-[family-name:var(--font-poppins)]">
      {/* Full-Screen Tropical Sunset & Turquoise Ocean Background (sharp, unblurred, gentle zoom) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden animate-login-bg-zoom"
      >
        <Image
          src="/images/tripora-login-background.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          quality={75}
          className="object-cover object-center"
        />
      </div>

      {/* Very subtle edge vignette only for top-left white logo legibility while preserving full beach colors */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-br from-[#082B33]/35 via-transparent to-[#3B264E]/22"
      />

      {/* Main Responsive Split Container: Top-Left Branding + Right Vertically Centered Card */}
      <div className="relative z-10 w-full max-w-7xl mx-auto min-h-screen px-5 sm:px-10 lg:px-14 py-7 sm:py-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-7 lg:gap-12">
        {/* Top-Left Brand Identity */}
        <div className="lg:self-start lg:pt-2 flex flex-col items-start space-y-1.5">
          <div className="inline-flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FFC857] shadow-[0_0_12px_rgba(255,200,87,0.95)] ring-2 ring-[#FFD0D9]/60" />
            <span className="font-[family-name:var(--font-playfair)] font-bold text-2xl sm:text-3xl tracking-[0.22em] uppercase text-[#FFFFFF] drop-shadow-[0_2px_10px_rgba(8,40,48,0.55)]">
              TRIPORA
            </span>
          </div>
          <p className="italic text-sm sm:text-base tracking-wide text-[#FFD0D9] drop-shadow-[0_2px_10px_rgba(8,40,48,0.6)] pl-5">
            Discover. Explore. Experience.
          </p>
        </div>

        {/* Right-Aligned Vertically Centered Login Card */}
        <div className="w-full flex justify-center lg:justify-end flex-1 lg:flex-initial items-center">
          <Suspense
            fallback={
              <div className="w-full max-w-[446px] min-h-[560px] flex items-center justify-center rounded-[28px] bg-[#FFFFFF]/[0.94] backdrop-blur-md border border-[#16B8B0]/35 px-8 py-12 text-center text-xs font-medium text-[#087F83] shadow-xl">
                {loadingLabel}
              </div>
            }
          >
            {children}
          </Suspense>
        </div>
      </div>
    </main>
  );
}
