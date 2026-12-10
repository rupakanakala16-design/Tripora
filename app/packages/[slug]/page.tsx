"use client";

import React, { Suspense, use } from "react";
import BookNowJourney from "../../components/BookNowJourney";

export default function PackageDetailBookingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#09080B] text-[#E8CBD8] flex items-center justify-center text-xs font-mono">
          Loading curated Tripora booking journey...
        </div>
      }
    >
      <BookNowJourney initialSlug={slug} />
    </Suspense>
  );
}
