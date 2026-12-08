import { resolveItineraryDayImage } from "./destinations";
import type { DestinationRecord, ItineraryDay, TripItinerary } from "./types";

export interface ItineraryInput {
  destination: DestinationRecord;
  travelMood: string;
}

export interface ItineraryGenerator {
  generate(input: ItineraryInput): Promise<TripItinerary>;
}

interface MoodProfile {
  pacing: string;
  focusLabel: string;
  morningCue: string;
  eveningCue: string;
  packingExtras: string[];
}

function resolveMoodProfile(moodRaw: string): MoodProfile {
  const mood = moodRaw.toLowerCase();

  if (/(quiet|calm|peace|zen|serene|slow|lantern|tea|meditat)/.test(mood)) {
    return {
      pacing: "Unrushed & Contemplative",
      focusLabel: "Quiet Sanctuary & Atmospheric Light",
      morningCue: "Early-hour quiet walk before crowds arrive",
      eveningCue: "Soft lantern twilight stroll and warm tea ritual",
      packingExtras: ["Layered linen or merino wrap", "Polarized lens filter", "Field journal"],
    };
  }

  if (/(photo|cinema|film|camera|sunset|sunrise|golden|twilight|aesthetic)/.test(mood)) {
    return {
      pacing: "Golden-Hour Timed",
      focusLabel: "Cinematic Light & Composition",
      morningCue: "Pre-dawn scouting for blue-hour silhouettes and reflections",
      eveningCue: "Twilight vantage positioning 45 minutes before sunset",
      packingExtras: ["Compact travel tripod", "24-70mm versatile lens", "Neutral density filter"],
    };
  }

  if (/(adventure|hike|trek|mountain|climb|alpine|glacier|wild|explore)/.test(mood)) {
    return {
      pacing: "Active Expedition",
      focusLabel: "High-Vantage Trails & Ridge Crossings",
      morningCue: "Crisp morning ascent toward elevated panoramic overlooks",
      eveningCue: "Recovery fireside dinner under high-altitude stars",
      packingExtras: ["All-weather trail boots", "Windproof shell", "Hydration flask"],
    };
  }

  if (/(culture|history|heritage|art|craft|market|food|spice|local|temple|fort)/.test(mood)) {
    return {
      pacing: "Deep Cultural Immersion",
      focusLabel: "Living Heritage & Artisan Craft",
      morningCue: "Guided architectural walk through historic stone courtyards",
      eveningCue: "Artisan quarter tasting route and night-market illumination",
      packingExtras: ["Comfortable walking shoes", "Compact daypack", "Offline heritage map"],
    };
  }

  return {
    pacing: "Balanced Cinematic Flow",
    focusLabel: "Atmospheric Discovery & Iconic Vistas",
    morningCue: "Soft morning arrival at the primary landmark overlook",
    eveningCue: "Sunset vantage point paired with regional dining",
    packingExtras: ["Breathable evening layers", "Wide-angle camera lens", "Portable charger"],
  };
}

function capitalize(str: string): string {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function buildDestinationDays(dest: DestinationRecord, profile: MoodProfile): ItineraryDay[] {
  const regionShort = dest.region.split(",")[0].trim();

  const day1Activities = [
    `${profile.morningCue} at ${dest.name} (${dest.coordinates}).`,
    `${capitalize(dest.description.replace(/\.$/, ""))}.`,
    dest.bestAngle
      ? `Position early along ${dest.bestAngle.charAt(0).toLowerCase() + dest.bestAngle.slice(1)}.`
      : `Trace primary viewpoints around ${dest.location} at ${dest.elevation} elevation.`,
    dest.timing
      ? `Plan arrival around monument hours (${dest.timing}).`
      : `Settle in for ${dest.season.toLowerCase()} illumination across ${regionShort}.`,
  ];

  const day2Activities = [
    `Explore nearby sanctuaries and scenic corridors surrounding ${dest.location}.`,
    `Follow a ${profile.pacing.toLowerCase()} pace tailored to your travel mood.`,
    `${capitalize(profile.eveningCue)} as dusk settles over ${regionShort}.`,
  ];

  const day3Activities = [
    `Return to your favorite ${dest.name} overlook in crisp morning air.`,
    `Explore quieter local pathways and artisan stops in ${regionShort}.`,
    `Conclude your ${dest.season.toLowerCase()} journey with an unhurried midday reflection.`,
  ];

  const day1Img = resolveItineraryDayImage(dest.id, 1, dest.dayImages?.[0]);
  const day2Img = resolveItineraryDayImage(dest.id, 2, dest.dayImages?.[1]);
  const day3Img = resolveItineraryDayImage(dest.id, 3, dest.dayImages?.[2]);

  return [
    {
      day: 1,
      title: `Arrival & First Light in ${dest.name}`,
      timeOfDay: "Sunrise → Twilight",
      timeLabel: "Sunrise → Twilight",
      image: day1Img,
      imageAlt: `${dest.name} in ${dest.season} light`,
      activities: day1Activities,
      activity: day1Activities.join(" "),
      atmosphere: `${dest.season} palette at ${dest.elevation} elevation`,
      photoTip:
        dest.bestAngle ||
        `Frame ${dest.name} during blue hour with foreground texture from ${regionShort}.`,
    },
    {
      day: 2,
      title: `${profile.focusLabel} Immersion`,
      timeOfDay: "Morning → Golden Hour",
      timeLabel: "Morning → Golden Hour",
      image: day2Img,
      imageAlt: `Scenic surroundings and golden hour viewpoints near ${dest.name}`,
      activities: day2Activities,
      activity: day2Activities.join(" "),
      atmosphere: `${profile.pacing} rhythm tailored to your mood`,
      photoTip: `Capture warm side-lighting across ${regionShort} textures 30 minutes before dusk.`,
    },
    {
      day: 3,
      title: `Reflective Dawn & Hidden Corners`,
      timeOfDay: "Dawn → Midday",
      timeLabel: "Dawn → Midday",
      image: day3Img,
      imageAlt: `Quiet morning view and local corners around ${dest.name}`,
      activities: day3Activities,
      activity: day3Activities.join(" "),
      atmosphere: "Quiet departure glow & unhurried reflection",
      photoTip: `Shoot wide environmental frames showing the scale of ${dest.name} (${dest.elevation}).`,
    },
  ];
}

export function getDayActivities(day: ItineraryDay): string[] {
  if (Array.isArray(day.activities) && day.activities.length > 0) {
    return day.activities;
  }
  const raw = (day.activity || "").trim();
  if (!raw) return [];
  const parts = raw
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [raw];
}

export class RuleBasedItineraryGenerator implements ItineraryGenerator {
  async generate({ destination, travelMood }: ItineraryInput): Promise<TripItinerary> {
    const cleanMood = travelMood.trim() || "Cinematic Sunset & Cultural Discovery";
    const profile = resolveMoodProfile(cleanMood);
    const days = buildDestinationDays(destination, profile);

    const highlights = [
      `${destination.season} atmospheric window at ${destination.elevation}`,
      `Coordinates ${destination.coordinates} — ${destination.location}`,
      destination.bestAngle
        ? `Signature viewpoint: ${destination.bestAngle}`
        : `Curated around "${cleanMood}" pacing`,
    ];

    const packingNotes = [
      ...profile.packingExtras,
      destination.timing ? `Local hours note: ${destination.timing}` : `Seasonal prep: ${destination.season}`,
    ];

    return {
      title: `${destination.name}: ${profile.focusLabel}`,
      subtitle: `3-day rule-curated expedition tailored to "${cleanMood}"`,
      destinationId: destination.id,
      destinationName: destination.name,
      travelMood: cleanMood,
      bestWindow: destination.season,
      pacing: profile.pacing,
      highlights,
      days,
      packingNotes,
      generatedBy: "tripora-rule-engine-v1",
      generatedAt: new Date().toISOString(),
    };
  }
}

export const defaultItineraryGenerator: ItineraryGenerator = new RuleBasedItineraryGenerator();
