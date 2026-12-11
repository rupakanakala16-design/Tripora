export interface DestinationVisualTheme {
  key: string;
  label: string;
  backdropImage: string;
  backdropOpacity: number;
  backdropVeil: string;
  baseBgColor: string;
  primaryGlow: string;
  secondaryGlow: string;
  tertiaryGlow: string;
  accentColor: string;
  accentSoft: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  ctaGradient: string;
  ctaTextColor: string;
  cardBg: string;
  cardInnerBg: string;
  cardBorder: string;
  navBg: string;
  navBorder: string;
  navActiveBg: string;
  navActiveBorder: string;
  atmosphereNote: string;
}

const DEFAULT_THEME: DestinationVisualTheme = {
  key: "tripora-plum",
  label: "Tripora Signature Atmosphere",
  backdropImage: "/images/tripora-login-background.jpg",
  backdropOpacity: 0.84,
  backdropVeil:
    "linear-gradient(155deg, rgba(24,10,34,0.46) 0%, rgba(44,18,56,0.34) 50%, rgba(16,8,24,0.52) 100%)",
  baseBgColor: "#14091E",
  primaryGlow: "rgba(255, 159, 199, 0.30)",
  secondaryGlow: "rgba(181, 137, 234, 0.24)",
  tertiaryGlow: "rgba(22, 184, 176, 0.20)",
  accentColor: "#F6D992",
  accentSoft: "#FFB3D1",
  badgeBg: "rgba(28, 12, 38, 0.58)",
  badgeBorder: "rgba(246, 217, 146, 0.50)",
  badgeText: "#FFF1C9",
  ctaGradient: "linear-gradient(120deg, #FAE6B8 0%, #ECC072 52%, #DA9E49 100%)",
  ctaTextColor: "#241326",
  cardBg: "rgba(24, 11, 34, 0.62)",
  cardInnerBg: "rgba(16, 7, 24, 0.52)",
  cardBorder: "rgba(255, 179, 209, 0.36)",
  navBg: "rgba(26, 11, 36, 0.58)",
  navBorder: "rgba(255, 179, 209, 0.28)",
  navActiveBg: "rgba(255, 159, 199, 0.24)",
  navActiveBorder: "rgba(255, 179, 209, 0.72)",
  atmosphereNote: "Luminous Plum • Sakura Glow • Champagne Gold",
};

export function resolveDestinationTheme(input: {
  destinationId?: string | null;
  destinationName?: string | null;
  destinationRegion?: string | null;
  imageUrl?: string | null;
  galleryImages?: string[] | null;
}): DestinationVisualTheme {
  const token = [
    input.destinationId || "",
    input.destinationName || "",
    input.destinationRegion || "",
  ]
    .join(" ")
    .toLowerCase();

  const packagePrimaryImage =
    (input.imageUrl && input.imageUrl.trim()) ||
    (input.galleryImages && input.galleryImages[0]) ||
    "";

  // 1. Agra & Taj Mahal Heritage — Bright Taj sunset, pink, plum, champagne gold
  if (/\b(agra|taj|mughal|fatehpur|mehtab)\b/.test(token)) {
    return {
      key: "agra-heritage",
      label: "Mughal Sunset Heritage",
      backdropImage: packagePrimaryImage || "/tanarch-taj.jpg",
      backdropOpacity: 0.88,
      backdropVeil:
        "linear-gradient(160deg, rgba(44,16,48,0.42) 0%, rgba(72,24,62,0.28) 48%, rgba(28,11,34,0.48) 100%)",
      baseBgColor: "#1D0B24",
      primaryGlow: "rgba(255, 148, 194, 0.32)",
      secondaryGlow: "rgba(168, 85, 247, 0.22)",
      tertiaryGlow: "rgba(244, 208, 138, 0.24)",
      accentColor: "#F9E0A2",
      accentSoft: "#FFB4D2",
      badgeBg: "rgba(42, 16, 46, 0.56)",
      badgeBorder: "rgba(249, 224, 162, 0.56)",
      badgeText: "#FFF2CE",
      ctaGradient: "linear-gradient(120deg, #FBE7B8 0%, #EDC06F 52%, #D79C46 100%)",
      ctaTextColor: "#261124",
      cardBg: "rgba(34, 14, 42, 0.58)",
      cardInnerBg: "rgba(22, 8, 28, 0.48)",
      cardBorder: "rgba(249, 224, 162, 0.38)",
      navBg: "rgba(40, 15, 46, 0.56)",
      navBorder: "rgba(255, 180, 210, 0.32)",
      navActiveBg: "rgba(255, 148, 194, 0.25)",
      navActiveBorder: "rgba(249, 224, 162, 0.72)",
      atmosphereNote: "Taj Sunset • Royal Plum • Champagne Gold",
    };
  }

  // 2. Goa & Tropical Beaches — Bright turquoise ocean beach, ocean blue & coral
  if (/\b(goa|beach|island|maldives|amalfi|andaman|bali|santorini|coast|tropical)\b/.test(token)) {
    return {
      key: "coastal-sunset",
      label: "Tropical Shoreline Sunset",
      backdropImage: packagePrimaryImage || "/bg.jpg",
      backdropOpacity: 0.9,
      backdropVeil:
        "linear-gradient(160deg, rgba(6,44,64,0.38) 0%, rgba(12,68,86,0.24) 50%, rgba(8,30,48,0.46) 100%)",
      baseBgColor: "#062130",
      primaryGlow: "rgba(45, 212, 191, 0.30)",
      secondaryGlow: "rgba(56, 189, 248, 0.26)",
      tertiaryGlow: "rgba(251, 113, 133, 0.24)",
      accentColor: "#67F2E8",
      accentSoft: "#FF9F96",
      badgeBg: "rgba(7, 40, 58, 0.56)",
      badgeBorder: "rgba(103, 242, 232, 0.55)",
      badgeText: "#D6FFFB",
      ctaGradient: "linear-gradient(120deg, #74F2E9 0%, #38BDF8 52%, #FF9387 100%)",
      ctaTextColor: "#07202C",
      cardBg: "rgba(6, 33, 49, 0.56)",
      cardInnerBg: "rgba(5, 22, 35, 0.48)",
      cardBorder: "rgba(103, 242, 232, 0.40)",
      navBg: "rgba(6, 38, 56, 0.54)",
      navBorder: "rgba(103, 242, 232, 0.34)",
      navActiveBg: "rgba(45, 212, 191, 0.25)",
      navActiveBorder: "rgba(103, 242, 232, 0.78)",
      atmosphereNote: "Turquoise Lagoon • Ocean Blue • Sunset Coral",
    };
  }

  // 3. Manali, Himalayas, Kashmir, Darjeeling & Alpine Peaks — Bright mountain light, icy blue, lavender, silver
  if (/\b(manali|himalaya|ladakh|kashmir|srinagar|gulmarg|darjeeling|kanchenjunga|shimla|dolomites|alps|swiss|patagonia|mountain|snow|glacial)\b/.test(token)) {
    return {
      key: "alpine-frost",
      label: "Alpine Light & Mountain Frost",
      backdropImage: packagePrimaryImage || "/destinations/manali-rohtang.jpg",
      backdropOpacity: 0.88,
      backdropVeil:
        "linear-gradient(160deg, rgba(16,28,54,0.40) 0%, rgba(36,44,82,0.26) 50%, rgba(14,22,42,0.46) 100%)",
      baseBgColor: "#0E172E",
      primaryGlow: "rgba(125, 211, 252, 0.28)",
      secondaryGlow: "rgba(196, 181, 253, 0.26)",
      tertiaryGlow: "rgba(226, 232, 240, 0.20)",
      accentColor: "#BFE8FF",
      accentSoft: "#D8C8FF",
      badgeBg: "rgba(17, 29, 56, 0.56)",
      badgeBorder: "rgba(191, 232, 255, 0.55)",
      badgeText: "#ECF7FF",
      ctaGradient: "linear-gradient(120deg, #E2F2FF 0%, #93C5FD 50%, #C4B5FD 100%)",
      ctaTextColor: "#101B36",
      cardBg: "rgba(15, 25, 48, 0.58)",
      cardInnerBg: "rgba(10, 17, 36, 0.48)",
      cardBorder: "rgba(191, 232, 255, 0.38)",
      navBg: "rgba(16, 27, 52, 0.56)",
      navBorder: "rgba(196, 181, 253, 0.34)",
      navActiveBg: "rgba(147, 197, 253, 0.24)",
      navActiveBorder: "rgba(191, 232, 255, 0.78)",
      atmosphereNote: "Icy Sky Blue • Alpine Lavender • Crisp Silver",
    };
  }

  // 4. Kerala Backwaters, Munnar & Ooty Nilgiris — Lush green, emerald, teal & warm gold
  if (/\b(kerala|munnar|ooty|nilgiri|alleppey|backwater|houseboat|wayanad|coorg|tea|emerald)\b/.test(token)) {
    return {
      key: "emerald-backwaters",
      label: "Emerald Backwaters Sanctuary",
      backdropImage: packagePrimaryImage || "/destinations/torres-del-paine.jpg",
      backdropOpacity: 0.88,
      backdropVeil:
        "linear-gradient(160deg, rgba(6,44,36,0.40) 0%, rgba(12,68,58,0.26) 50%, rgba(6,30,26,0.48) 100%)",
      baseBgColor: "#06211B",
      primaryGlow: "rgba(52, 211, 153, 0.28)",
      secondaryGlow: "rgba(45, 212, 191, 0.24)",
      tertiaryGlow: "rgba(244, 208, 138, 0.22)",
      accentColor: "#6EE7B7",
      accentSoft: "#5EEAD4",
      badgeBg: "rgba(7, 42, 34, 0.56)",
      badgeBorder: "rgba(110, 231, 183, 0.52)",
      badgeText: "#D1FAE5",
      ctaGradient: "linear-gradient(120deg, #A7F3D0 0%, #34D399 48%, #F4D08A 100%)",
      ctaTextColor: "#06241D",
      cardBg: "rgba(6, 36, 30, 0.58)",
      cardInnerBg: "rgba(4, 24, 20, 0.48)",
      cardBorder: "rgba(110, 231, 183, 0.38)",
      navBg: "rgba(6, 40, 32, 0.56)",
      navBorder: "rgba(110, 231, 183, 0.34)",
      navActiveBg: "rgba(52, 211, 153, 0.24)",
      navActiveBorder: "rgba(244, 208, 138, 0.72)",
      atmosphereNote: "Lush Emerald • Lagoon Teal • Warm Gold",
    };
  }

  // 5. Paris & Eiffel Boulevards — Eiffel Tower sky, rose, plum & champagne
  if (/\b(paris|france|eiffel|louvre|seine|europe)\b/.test(token)) {
    return {
      key: "paris-rose",
      label: "Parisian Sakura & Eiffel Glow",
      backdropImage: packagePrimaryImage || "/tripora-paris.jpg",
      backdropOpacity: 0.88,
      backdropVeil:
        "linear-gradient(160deg, rgba(44,18,52,0.40) 0%, rgba(76,34,76,0.26) 50%, rgba(28,12,34,0.46) 100%)",
      baseBgColor: "#1B0B22",
      primaryGlow: "rgba(255, 159, 199, 0.30)",
      secondaryGlow: "rgba(192, 132, 252, 0.24)",
      tertiaryGlow: "rgba(245, 215, 152, 0.22)",
      accentColor: "#F9E0A4",
      accentSoft: "#FFBDD7",
      badgeBg: "rgba(46, 18, 52, 0.56)",
      badgeBorder: "rgba(255, 179, 209, 0.55)",
      badgeText: "#FFE6F0",
      ctaGradient: "linear-gradient(120deg, #FFE1EE 0%, #FF9FC7 46%, #F4D08A 100%)",
      ctaTextColor: "#28112B",
      cardBg: "rgba(36, 15, 42, 0.58)",
      cardInnerBg: "rgba(22, 8, 28, 0.48)",
      cardBorder: "rgba(255, 159, 199, 0.38)",
      navBg: "rgba(42, 16, 48, 0.56)",
      navBorder: "rgba(255, 159, 199, 0.34)",
      navActiveBg: "rgba(255, 159, 199, 0.26)",
      navActiveBorder: "rgba(249, 224, 164, 0.78)",
      atmosphereNote: "Parisian Rose • Velvet Plum • Champagne",
    };
  }

  // 6. Desert Dunes (Sahara, Morocco) — Bright amber sunset dunes, terracotta, gold
  if (/\b(sahara|merzouga|desert|dune|erg|jaisalmer|dubai)\b/.test(token)) {
    return {
      key: "desert-amber",
      label: "Golden Dune Twilight",
      backdropImage: packagePrimaryImage || "/destinations/erg-chebbi.jpg",
      backdropOpacity: 0.88,
      backdropVeil:
        "linear-gradient(160deg, rgba(46,20,18,0.40) 0%, rgba(74,34,26,0.26) 50%, rgba(28,12,18,0.48) 100%)",
      baseBgColor: "#1D0E12",
      primaryGlow: "rgba(251, 146, 60, 0.28)",
      secondaryGlow: "rgba(192, 132, 252, 0.22)",
      tertiaryGlow: "rgba(252, 211, 77, 0.24)",
      accentColor: "#FDE084",
      accentSoft: "#FDBA74",
      badgeBg: "rgba(46, 20, 18, 0.56)",
      badgeBorder: "rgba(253, 224, 132, 0.52)",
      badgeText: "#FEF3C7",
      ctaGradient: "linear-gradient(120deg, #FEF0B8 0%, #FBBF24 50%, #F97316 100%)",
      ctaTextColor: "#26120B",
      cardBg: "rgba(38, 17, 16, 0.58)",
      cardInnerBg: "rgba(24, 10, 12, 0.48)",
      cardBorder: "rgba(253, 211, 77, 0.38)",
      navBg: "rgba(42, 19, 18, 0.56)",
      navBorder: "rgba(253, 211, 77, 0.34)",
      navActiveBg: "rgba(251, 146, 60, 0.25)",
      navActiveBorder: "rgba(253, 224, 132, 0.78)",
      atmosphereNote: "Warm Amber Dunes • Starlight Plum • Sunlit Gold",
    };
  }

  // 7. Kyoto / East Asia Sakura — Bright twilight cherry blossoms & warm lantern amber
  if (/\b(kyoto|japan|arashiyama|tokyo|sakura)\b/.test(token)) {
    return {
      key: "kyoto-sakura",
      label: "Arashiyama Sakura Twilight",
      backdropImage: packagePrimaryImage || "/tripora-kyoto.jpg",
      backdropOpacity: 0.88,
      backdropVeil:
        "linear-gradient(160deg, rgba(40,14,44,0.40) 0%, rgba(62,24,60,0.26) 50%, rgba(22,10,28,0.48) 100%)",
      baseBgColor: "#1A0A20",
      primaryGlow: "rgba(255, 140, 190, 0.30)",
      secondaryGlow: "rgba(217, 199, 242, 0.24)",
      tertiaryGlow: "rgba(251, 191, 36, 0.20)",
      accentColor: "#F9E0A4",
      accentSoft: "#FFB3D1",
      badgeBg: "rgba(40, 14, 44, 0.56)",
      badgeBorder: "rgba(255, 179, 209, 0.52)",
      badgeText: "#FFE2EE",
      ctaGradient: "linear-gradient(120deg, #FDE2EE 0%, #FF9FC7 48%, #F4D08A 100%)",
      ctaTextColor: "#261028",
      cardBg: "rgba(32, 13, 38, 0.58)",
      cardInnerBg: "rgba(20, 8, 25, 0.48)",
      cardBorder: "rgba(255, 159, 199, 0.38)",
      navBg: "rgba(38, 15, 42, 0.56)",
      navBorder: "rgba(255, 159, 199, 0.34)",
      navActiveBg: "rgba(255, 140, 190, 0.24)",
      navActiveBorder: "rgba(249, 224, 164, 0.78)",
      atmosphereNote: "Sakura Blossom • Cedar Lantern • Velvet Plum",
    };
  }

  // 8. Jaipur & Royal Rajasthan Heritage — Terracotta pink, royal plum & warm gold
  if (/\b(jaipur|amber|hawa|rajasthan|udaipur|jodhpur)\b/.test(token)) {
    return {
      key: "jaipur-heritage",
      label: "Pink City Heritage & Warm Gold",
      backdropImage: packagePrimaryImage || "/destinations/jaipur.jpg",
      backdropOpacity: 0.88,
      backdropVeil:
        "linear-gradient(160deg, rgba(56,18,40,0.40) 0%, rgba(84,28,52,0.26) 50%, rgba(32,12,26,0.48) 100%)",
      baseBgColor: "#210B1A",
      primaryGlow: "rgba(255, 138, 168, 0.30)",
      secondaryGlow: "rgba(245, 158, 11, 0.22)",
      tertiaryGlow: "rgba(246, 217, 146, 0.24)",
      accentColor: "#F9E0A2",
      accentSoft: "#FFAEC3",
      badgeBg: "rgba(48, 16, 36, 0.56)",
      badgeBorder: "rgba(249, 224, 162, 0.56)",
      badgeText: "#FFF2CE",
      ctaGradient: "linear-gradient(120deg, #FBE7B8 0%, #F4B970 52%, #E58C68 100%)",
      ctaTextColor: "#26111F",
      cardBg: "rgba(40, 14, 30, 0.58)",
      cardInnerBg: "rgba(24, 8, 18, 0.48)",
      cardBorder: "rgba(255, 174, 195, 0.38)",
      navBg: "rgba(46, 16, 34, 0.56)",
      navBorder: "rgba(255, 174, 195, 0.34)",
      navActiveBg: "rgba(255, 138, 168, 0.26)",
      navActiveBorder: "rgba(249, 224, 162, 0.78)",
      atmosphereNote: "Terracotta Rose • Royal Plum • Heritage Gold",
    };
  }

  // 9. Rishikesh & Sacred Himalayan River — River turquoise, mist blue & golden dusk
  if (/\b(rishikesh|ganga|haridwar|uttarakhand)\b/.test(token)) {
    return {
      key: "rishikesh-river",
      label: "Himalayan Riverbank & Golden Mist",
      backdropImage: packagePrimaryImage || "/destinations/rishikesh.jpg",
      backdropOpacity: 0.88,
      backdropVeil:
        "linear-gradient(160deg, rgba(10,40,48,0.38) 0%, rgba(16,60,64,0.24) 50%, rgba(10,28,36,0.46) 100%)",
      baseBgColor: "#081E24",
      primaryGlow: "rgba(45, 212, 191, 0.28)",
      secondaryGlow: "rgba(251, 191, 36, 0.24)",
      tertiaryGlow: "rgba(186, 230, 253, 0.20)",
      accentColor: "#FDE084",
      accentSoft: "#7EEAE4",
      badgeBg: "rgba(10, 38, 44, 0.56)",
      badgeBorder: "rgba(126, 234, 228, 0.54)",
      badgeText: "#D8FFFC",
      ctaGradient: "linear-gradient(120deg, #99F6E4 0%, #34D399 50%, #FCD34D 100%)",
      ctaTextColor: "#072026",
      cardBg: "rgba(8, 34, 40, 0.58)",
      cardInnerBg: "rgba(5, 22, 28, 0.48)",
      cardBorder: "rgba(126, 234, 228, 0.38)",
      navBg: "rgba(9, 38, 44, 0.56)",
      navBorder: "rgba(126, 234, 228, 0.34)",
      navActiveBg: "rgba(45, 212, 191, 0.24)",
      navActiveBorder: "rgba(253, 224, 132, 0.76)",
      atmosphereNote: "Ganga Emerald • Himalayan Mist • Warm Gold",
    };
  }

  return {
    ...DEFAULT_THEME,
    backdropImage: packagePrimaryImage || DEFAULT_THEME.backdropImage,
    label: input.destinationName ? `${input.destinationName} Edition` : DEFAULT_THEME.label,
  };
}

export function resolvePackagePlaceImage(input: {
  dayImage?: string | null;
  galleryImages?: string[] | null;
  packageImage: string;
  index: number;
  usedImages?: string[] | null;
}): string {
  const used = new Set(
    (Array.isArray(input.usedImages) ? input.usedImages : [])
      .filter((x) => typeof x === "string" && x.trim().length > 0)
      .map((x) => x.trim())
  );
  const gallery = Array.isArray(input.galleryImages)
    ? input.galleryImages
        .filter((x) => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim())
    : [];
  const dayImage =
    input.dayImage && input.dayImage.trim() ? input.dayImage.trim() : "";
  if (dayImage && !used.has(dayImage)) {
    return dayImage;
  }
  // Deterministic fallback: scan the gallery from this day's index for the
  // first image not already used elsewhere in the itinerary.
  if (gallery.length > 0) {
    for (let offset = 0; offset < gallery.length; offset++) {
      const candidate = gallery[(input.index + offset) % gallery.length];
      if (!used.has(candidate)) return candidate;
    }
    // Every gallery image is already used: keep the day's own image rather
    // than repeating another day's photograph (or the package cover).
    if (dayImage) return dayImage;
    return gallery[input.index % gallery.length];
  }
  return dayImage || input.packageImage;
}
