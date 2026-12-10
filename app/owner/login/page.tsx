"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import TriporaAuthShell, { GoogleOAuthButton } from "@/app/components/TriporaAuthShell";
import { sanitizeOwnerRedirect } from "@/lib/auth-edge";

function OwnerLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const redirectTarget = sanitizeOwnerRedirect(searchParams.get("redirect"), "/owner");
  const urlError = searchParams.get("error");
  const urlErrorDesc = searchParams.get("error_description");

  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(() =>
    urlErrorDesc
      ? urlErrorDesc
      : urlError
        ? "Unable to complete Owner authentication. Please sign in with your authorized Owner Google account."
        : null
  );

  useEffect(() => {
    let active = true;
    const checkOwnerSession = async () => {
      try {
        const res = await fetch("/api/owner/session", { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!active || !json) return;
        setGoogleConfigured(Boolean(json.googleOAuthEnabled));
        if (json.authenticated) {
          router.replace(redirectTarget);
        }
      } catch {
        // Ignore transient check errors
      }
    };
    void checkOwnerSession();
    return () => {
      active = false;
    };
  }, [redirectTarget, router]);

  const handleGoogleOwnerContinue = () => {
    setErrorMsg(null);
    if (googleConfigured === false) {
      setErrorMsg(
        "Google Sign-In requires Supabase Auth & Google OAuth configuration on the server."
      );
      return;
    }
    setGoogleLoading(true);
    const params = new URLSearchParams();
    params.set("portal", "owner");
    if (redirectTarget !== "/owner") {
      params.set("redirect", redirectTarget);
    }
    window.location.href = `/api/auth/oauth/google?${params.toString()}`;
  };

  return (
    <section
      data-testid="owner-login-glass-card"
      className="animate-login-card-enter w-full max-w-[446px] rounded-[28px] bg-[#FFFFFF]/[0.94] backdrop-blur-md border border-[#16B8B0]/35 shadow-[0_26px_75px_rgba(8,52,64,0.28),0_0_0_1px_rgba(255,208,217,0.35)] px-6 py-7 sm:px-9 sm:py-9 text-[#263238]"
    >
      {/* Subtle top tropical accent strip */}
      <div
        aria-hidden="true"
        className="h-1 w-16 rounded-full bg-[linear-gradient(90deg,#F28CA8_0%,#FFB38A_50%,#16B8B0_100%)] mb-4"
      />

      {/* Portal Type Pill */}
      <div className="inline-flex items-center gap-2 rounded-full bg-[#16B8B0]/10 border border-[#16B8B0]/35 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#05676B] mb-3">
        <span className="w-1.5 h-1.5 rounded-full bg-[#087F83]" />
        <span>Authorized Owner Portal</span>
      </div>

      {/* Card Header */}
      <header className="space-y-2 mb-6">
        <h1 className="font-[family-name:var(--font-playfair)] font-bold text-3xl sm:text-[32px] leading-tight tracking-tight text-[#087F83]">
          Owner Portal Sign In
        </h1>
        <p className="text-xs sm:text-[13px] leading-relaxed text-[#5F6B72]">
          Sign in with the dedicated Tripora Owner Google account to manage destinations, travel packages, customer bookings, and custom trip quotations.
        </p>
      </header>

      {/* Feedback Banner */}
      {errorMsg && (
        <div
          role="alert"
          data-testid="owner-login-error-banner"
          className="mb-5 rounded-2xl bg-[#FFD0D9]/45 border border-[#F28CA8] px-4 py-3 text-xs text-[#59416F] font-medium leading-relaxed"
        >
          {errorMsg}
        </div>
      )}

      {/* Google OAuth Button (Owner Only — No Public Registration) */}
      <div className="space-y-5">
        <GoogleOAuthButton
          testId="owner-google-login-btn"
          loading={googleLoading}
          onClick={handleGoogleOwnerContinue}
          label="Continue with Google (Owner)"
        />

        <div className="rounded-2xl bg-[#F4FAFA] border border-[#16B8B0]/25 px-4 py-3 text-[11px] leading-relaxed text-[#455A64]">
          <p className="font-semibold text-[#05676B] mb-1">Server-Verified Role Enforcement</p>
          <p>
            Access is restricted strictly to accounts assigned the <code className="font-mono text-[#087F83]">owner</code> role in the server database. Customer Google accounts cannot sign into this portal.
          </p>
        </div>

        <div className="pt-2 border-t border-[#E6ECEE] flex items-center justify-between text-xs text-[#525E65]">
          <span>Looking to plan a trip?</span>
          <Link
            href="/login"
            className="min-h-[24px] inline-flex items-center font-semibold text-[#05676B] hover:text-[#AD3259] transition-colors"
          >
            Customer Sign In →
          </Link>
        </div>
      </div>
    </section>
  );
}

export default function OwnerLoginPage() {
  return (
    <TriporaAuthShell loadingLabel="Loading Tripora Owner Portal...">
      <OwnerLoginContent />
    </TriporaAuthShell>
  );
}
