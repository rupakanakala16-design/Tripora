"use client";

import React, { useEffect } from "react";
import Link from "next/link";

export default function TriporaErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Tripora boundary caught runtime error:", error);
  }, [error]);

  return (
    <main className="min-h-screen w-full bg-[#09080B] text-[#FFFDFE] flex items-center justify-center px-6 py-16">
      <section className="bento-card-glass max-w-lg w-full p-8 text-center space-y-5">
        <span className="inline-flex px-3 py-1 rounded-full bg-rose-500/15 border border-rose-400/40 text-[10px] font-mono uppercase tracking-widest text-rose-200">
          UNEXPECTED EXPERIENCE INTERRUPTION
        </span>
        <h1 className="font-display font-bold text-3xl text-[#FFFDFE]">
          Something Went Off-Route
        </h1>
        <p className="text-xs sm:text-sm text-[#E8CBD8]/80 leading-relaxed">
          Your booking and account data remain safe. You can retry loading this view or return to Tripora.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="btn-tripora-cta !py-3 !px-6 !text-xs cursor-pointer"
          >
            Try Again
          </button>
          <Link
            href="/"
            className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
          >
            ← Back to Home
          </Link>
        </div>
      </section>
    </main>
  );
}
