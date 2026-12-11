import type { DestinationRecord } from "./types";

export const HERO_FEATURED_IDS = ["dolomites", "kyoto", "patagonia", "sahara"] as const;

export const AGRA_MUST_SEE_IDS = [
  "agra-fort",
  "itmad-ud-daulah",
  "mehtab-bagh",
  "fatehpur-sikri",
  "sadar-bazaar",
] as const;

export const INITIAL_DESTINATIONS: DestinationRecord[] = [
  {
    id: "dolomites",
    name: "Dolomites",
    region: "Northern Alps, Italy",
    location: "Northern Alps, Italy",
    description: "Dramatic limestone spires glowing in warm alpine amber light",
    highlight: "Dramatic limestone spires glowing in warm alpine amber light",
    coordinates: "46°26'N 11°51'E",
    elevation: "2,450m",
    season: "Autumn Sunset",
    image_url: "/destinations/dolomites.jpg",
    image: "/destinations/dolomites.jpg",
    dayImages: ["/destinations/dolomites.jpg", "/travel-poster.jpg", "/tripora-swiss.jpg"],
    category: "Alpine Sanctuary",
    keywords: ["mountains", "alps", "hiking", "sunset", "amber", "peaks", "italy", "adventure", "cliff"],
  },
  {
    id: "kyoto",
    name: "Kyoto Arashiyama",
    region: "Kansai, Japan",
    location: "Kansai, Japan",
    description: "Atmospheric cedar forests with quiet lantern-lit stone pathways",
    highlight: "Atmospheric cedar forests with quiet lantern-lit stone pathways",
    coordinates: "35°00'N 135°40'E",
    elevation: "380m",
    season: "Dusk Twilight",
    image_url: "/tripora-kyoto.jpg",
    image: "/tripora-kyoto.jpg",
    dayImages: ["/tripora-kyoto.jpg", "/tripora-culture.jpg", "/frames/ezgif-frame-001.webp"],
    category: "Cultural Sanctuary",
    keywords: ["sakura", "cherry blossom", "bamboo", "temple", "lantern", "tea", "japan", "quiet", "zen", "twilight"],
  },
  {
    id: "patagonia",
    name: "Torres del Paine",
    region: "Magallanes, Chile",
    location: "Magallanes, Chile",
    description: "Turquoise glacial lakes reflecting early morning golden sunbursts",
    highlight: "Turquoise glacial lakes reflecting early morning golden sunbursts",
    coordinates: "51°15'S 72°58'W",
    elevation: "1,200m",
    season: "Dawn Glacial",
    image_url: "/destinations/torres-del-paine.jpg",
    image: "/destinations/torres-del-paine.jpg",
    dayImages: ["/destinations/torres-del-paine.jpg", "/travel-poster.jpg", "/tripora-swiss.jpg"],
    category: "Glacial Wilderness",
    keywords: ["patagonia", "chile", "glacier", "lake", "dawn", "trekking", "wilderness", "mountains", "adventure"],
  },
  {
    id: "sahara",
    name: "Erg Chebbi",
    region: "Merzouga, Morocco",
    location: "Merzouga, Morocco",
    description: "Endless sculpted terracotta dunes casting long cinematic shadows",
    highlight: "Endless sculpted terracotta dunes casting long cinematic shadows",
    coordinates: "31°12'N 03°58'W",
    elevation: "740m",
    season: "Golden Hour",
    image_url: "/destinations/erg-chebbi.jpg",
    image: "/destinations/erg-chebbi.jpg",
    dayImages: [
      "/destinations/erg-chebbi.jpg",
      "/destinations/sahara-twilight.jpg",
      "/destinations/sahara-dawn.jpg",
    ],
    category: "Desert Horizon",
    keywords: ["desert", "dunes", "morocco", "sahara", "stargazing", "golden hour", "nomad", "sand", "quiet"],
  },
  {
    id: "paris",
    name: "Paris",
    region: "Île-de-France, France",
    location: "Île-de-France, France",
    description: "Springtime boulevards framed by cherry blossoms and iron-lace silhouettes at twilight",
    highlight: "Springtime boulevards framed by cherry blossoms and iron-lace silhouettes at twilight",
    coordinates: "48°51'N 02°21'E",
    elevation: "35m",
    season: "Sakura Spring",
    image_url: "/tripora-paris.jpg",
    image: "/tripora-paris.jpg",
    dayImages: ["/tripora-paris.jpg", "/destinations/paris-cafe.jpg", "/frames/ezgif-frame-078.webp"],
    category: "Editorial Cityscape",
    keywords: ["paris", "france", "sakura", "spring", "romantic", "architecture", "cafe", "twilight", "city"],
  },
  {
    id: "taj-mahal",
    name: "Taj Mahal",
    region: "Dharmapuri, Forest Colony, Agra",
    location: "Dharmapuri, Forest Colony, Agra",
    description:
      "Home to the magnificent Taj Mahal, a timeless symbol of love, architecture and unforgettable beauty.",
    highlight:
      "Home to the magnificent Taj Mahal, a timeless symbol of love, architecture and unforgettable beauty.",
    coordinates: "27°10'N 78°02'E",
    elevation: "171m",
    season: "Sunrise & Moonlight",
    image_url: "/tanarch-taj.jpg",
    image: "/tanarch-taj.jpg",
    dayImages: [
      "/tanarch-taj.jpg",
      "/destinations/mehtab-bagh.jpg",
      "/destinations/itmad-ud-daulah.jpg",
    ],
    category: "7 Wonders",
    tag: "UNESCO World Heritage",
    timing: "06:00 AM – 06:30 PM (Closed Fridays)",
    entryFee: "₹1,100 (Foreign) / ₹50 (Indian)",
    bestAngle: "Central reflection pool at first dawn light",
    keywords: ["agra", "india", "marble", "sunrise", "romantic", "heritage", "monument", "wonder", "mughal"],
  },
  {
    id: "agra-fort",
    name: "Agra Fort",
    region: "Rajakbazar, Agra",
    location: "Rajakbazar, Agra",
    description:
      "A colossal 16th-century fortress of red sandstone commanding the Yamuna River. Once the imperial seat of the Mughal emperors before the capital shifted to Delhi.",
    highlight:
      "A colossal 16th-century fortress of red sandstone commanding the Yamuna River. Once the imperial seat of the Mughal emperors before the capital shifted to Delhi.",
    coordinates: "27°10'N 78°01'E",
    elevation: "175m",
    season: "Golden Hour",
    image_url: "/destinations/agra-fort.jpg",
    image: "/destinations/agra-fort.jpg",
    dayImages: [
      "/destinations/agra-fort.jpg",
      "/destinations/mehtab-bagh.jpg",
      "/destinations/sadar-bazaar.jpg",
    ],
    category: "UNESCO World Heritage Site",
    tag: "Red Sandstone Citadel",
    distance: "2.5 km from Taj Mahal",
    timing: "06:00 AM – 06:00 PM",
    entryFee: "₹650 (Foreign) / ₹50 (Indian)",
    bestAngle: "Amar Singh Gate & Musamman Burj balcony overlooking Taj Mahal",
    keywords: ["agra", "fort", "sandstone", "history", "mughal", "heritage", "river", "architecture"],
  },
  {
    id: "itmad-ud-daulah",
    name: "Itmad-ud-Daulah",
    region: "Moti Bagh, Agra",
    location: "Moti Bagh",
    description:
      "Often hailed as the exquisite architectural draft for the Taj Mahal. Built by Queen Nur Jahan, featuring pure Rajasthan white marble adorned with delicate pietra dura inlays.",
    highlight:
      "Often hailed as the exquisite architectural draft for the Taj Mahal. Built by Queen Nur Jahan, featuring pure Rajasthan white marble adorned with delicate pietra dura inlays.",
    coordinates: "27°11'N 78°01'E",
    elevation: "168m",
    season: "Afternoon Glow",
    image_url: "/destinations/itmad-ud-daulah.jpg",
    image: "/destinations/itmad-ud-daulah.jpg",
    dayImages: [
      "/destinations/itmad-ud-daulah.jpg",
      "/destinations/mehtab-bagh.jpg",
      "/tanarch-taj.jpg",
    ],
    category: "Baby Taj",
    tag: "Jewel Box Inlay",
    distance: "4.1 km from Taj Mahal",
    timing: "06:00 AM – 06:00 PM",
    entryFee: "₹310 (Foreign) / ₹30 (Indian)",
    bestAngle: "Central river garden reflection walkway under golden hour light",
    keywords: ["agra", "baby taj", "marble", "inlay", "garden", "quiet", "heritage", "architecture"],
  },
  {
    id: "mehtab-bagh",
    name: "Mehtab Bagh",
    region: "Yamuna River, Agra",
    location: "Yamuna River",
    description:
      "The fabled Charbagh botanical sanctuary positioned directly opposite the Taj Mahal across the calm Yamuna River. The premier viewpoint for watching sunset colors transform the ivory marble.",
    highlight:
      "The fabled Charbagh botanical sanctuary positioned directly opposite the Taj Mahal across the calm Yamuna River. The premier viewpoint for watching sunset colors transform the ivory marble.",
    coordinates: "27°10'N 78°02'E",
    elevation: "165m",
    season: "Sunset Twilight",
    image_url: "/destinations/mehtab-bagh.jpg",
    image: "/destinations/mehtab-bagh.jpg",
    dayImages: [
      "/destinations/mehtab-bagh.jpg",
      "/tanarch-taj.jpg",
      "/destinations/agra-fort.jpg",
    ],
    category: "Taj Mahal Viewpoint",
    tag: "Moonlight River Vista",
    distance: "1.8 km from Taj Mahal",
    timing: "06:00 AM – 06:30 PM",
    entryFee: "₹300 (Foreign) / ₹25 (Indian)",
    bestAngle: "Riverside sandstone terrace at twilight as the monument glows",
    keywords: ["agra", "sunset", "garden", "yamuna", "river", "twilight", "photography", "quiet", "viewpoint"],
  },
  {
    id: "fatehpur-sikri",
    name: "Fatehpur Sikri",
    region: "Fatehpur Sikri, Agra",
    location: "Fatehpur Sikri",
    description:
      "An exceptionally preserved 16th-century Mughal red sandstone imperial capital founded by Emperor Akbar. Home to the towering Buland Darwaza ('Gate of Magnificence') and serene white marble courtyards.",
    highlight:
      "An exceptionally preserved 16th-century Mughal red sandstone imperial capital founded by Emperor Akbar. Home to the towering Buland Darwaza ('Gate of Magnificence') and serene white marble courtyards.",
    coordinates: "27°05'N 77°39'E",
    elevation: "210m",
    season: "Winter Morning",
    image_url: "/destinations/fatehpur-sikri.jpg",
    image: "/destinations/fatehpur-sikri.jpg",
    dayImages: [
      "/destinations/fatehpur-sikri.jpg",
      "/destinations/agra-fort.jpg",
      "/destinations/sadar-bazaar.jpg",
    ],
    category: "Historic City",
    tag: "Imperial Mughal Capital",
    distance: "36 km from Agra",
    timing: "06:00 AM – 06:00 PM",
    entryFee: "₹610 (Foreign) / ₹50 (Indian)",
    bestAngle: "Buland Darwaza flight of stairs and Diwan-i-Khas central column",
    keywords: ["agra", "historic", "citadel", "courtyard", "mughal", "heritage", "architecture", "history"],
  },
  {
    id: "sadar-bazaar",
    name: "Sadar Bazaar",
    region: "Agra, India",
    location: "Agra",
    description:
      "The pulsating cultural heart of Agra. Lined with artisan leather workshops, authentic Agra Petha sweet confectioners, hand-carved marble inlay ateliers, and glowing brass lantern bazaars.",
    highlight:
      "The pulsating cultural heart of Agra. Lined with artisan leather workshops, authentic Agra Petha sweet confectioners, hand-carved marble inlay ateliers, and glowing brass lantern bazaars.",
    coordinates: "27°09'N 78°00'E",
    elevation: "170m",
    season: "Evening Lanterns",
    image_url: "/destinations/sadar-bazaar.jpg",
    image: "/destinations/sadar-bazaar.jpg",
    dayImages: [
      "/destinations/sadar-bazaar.jpg",
      "/destinations/itmad-ud-daulah.jpg",
      "/destinations/mehtab-bagh.jpg",
    ],
    category: "Local Market",
    tag: "Artisan Crafts & Spices",
    distance: "3.2 km from Taj Mahal",
    timing: "11:30 AM – 09:30 PM (Closed Tuesdays)",
    entryFee: "Free Public Access",
    bestAngle: "Central lantern-lit street corridor during dusk twilight",
    keywords: ["agra", "market", "bazaar", "food", "lantern", "crafts", "evening", "culture", "shopping"],
  },
  {
    id: "goa",
    name: "Goa",
    region: "Goa, India",
    location: "South & North Coast, Goa, India",
    description: "Sunlit palm beaches, turquoise Arabian Sea coves, and relaxed sunset shorelines.",
    highlight: "Sunlit palm beaches, turquoise coves, and golden coastal sunsets.",
    coordinates: "15°00'N 74°01'E",
    elevation: "12m",
    season: "November – March",
    image_url: "/bg.jpg",
    image: "/bg.jpg",
    dayImages: ["/bg.jpg", "/destinations/goa.jpg", "/destinations/goa-fontainhas.jpg"],
    category: "Coastal Escape",
    tag: "Beach & Sunset",
    keywords: ["goa", "india", "beach", "sunset", "palolem", "ocean", "sea", "coastal", "palms"],
  },
  {
    id: "manali",
    name: "Manali",
    region: "Himachal Pradesh, India",
    location: "Kullu Valley, Himachal Pradesh, India",
    description: "Snow-dusted Himalayan valleys, pine forests along the Beas River, and Solang mountain passes.",
    highlight: "Alpine pine valleys, snow peaks, and crisp Beas riverside trails.",
    coordinates: "32°14'N 77°11'E",
    elevation: "2,050m",
    season: "March – June & Winter Snow",
    image_url: "/destinations/manali-rohtang.jpg",
    image: "/destinations/manali-rohtang.jpg",
    dayImages: ["/destinations/manali-rohtang.jpg", "/destinations/manali-solang.jpg", "/destinations/manali-hadimba.jpg"],
    category: "Himalayan Valley",
    tag: "Mountain & Snow",
    keywords: ["manali", "india", "himachal", "mountains", "snow", "solang", "river", "valley"],
  },
  {
    id: "kerala",
    name: "Kerala Backwaters",
    region: "Kerala, India",
    location: "Alleppey & Kumarakom, Kerala, India",
    description: "Calm coconut-lined backwater canals, traditional wooden houseboats, and lush spice gardens.",
    highlight: "Emerald canals, palm-fringed lagoons, and peaceful houseboat stays.",
    coordinates: "09°29'N 76°20'E",
    elevation: "10m",
    season: "September – March",
    image_url: "/destinations/kerala.jpg",
    image: "/destinations/kerala.jpg",
    dayImages: ["/destinations/kerala-kumarakom.jpg", "/destinations/kerala.jpg", "/destinations/kerala-kochi.jpg"],
    category: "Emerald Backwaters",
    tag: "Houseboats & Palms",
    keywords: ["kerala", "india", "alleppey", "backwaters", "houseboat", "lagoon", "nature"],
  },
  {
    id: "jaipur",
    name: "Jaipur",
    region: "Rajasthan, India",
    location: "Jaipur, Rajasthan, India",
    description: "Warm pink sandstone palaces, Amber Fort hilltops, and royal Mughal-Rajput courtyards.",
    highlight: "Pink City palaces, Hawa Mahal facade, and hilltop Amber Fort views.",
    coordinates: "26°55'N 75°49'E",
    elevation: "431m",
    season: "October – March",
    image_url: "/destinations/jaipur.jpg",
    image: "/destinations/jaipur.jpg",
    dayImages: ["/destinations/jaipur.jpg", "/destinations/jaipur-amber.jpg", "/destinations/jaipur-jal-mahal.jpg"],
    category: "Royal Heritage",
    tag: "Pink City Palaces",
    keywords: ["jaipur", "india", "rajasthan", "fort", "palace", "hawa mahal", "amber", "heritage"],
  },
  {
    id: "kashmir",
    name: "Kashmir",
    region: "Jammu & Kashmir, India",
    location: "Srinagar & Gulmarg, Kashmir, India",
    description: "Serene Dal Lake Shikara mornings, wooden houseboats, and snow-covered Gulmarg meadows.",
    highlight: "Dal Lake Shikara rides, alpine pine forests, and snow meadows.",
    coordinates: "34°05'N 74°47'E",
    elevation: "1,585m",
    season: "April – October & Winter",
    image_url: "/destinations/kashmir.jpg",
    image: "/destinations/kashmir.jpg",
    dayImages: ["/destinations/kashmir-srinagar.jpg", "/destinations/kashmir-gardens.jpg", "/destinations/kashmir-gulmarg.jpg"],
    category: "Alpine Lake Valley",
    tag: "Dal Lake & Gulmarg",
    keywords: ["kashmir", "india", "srinagar", "dal lake", "gulmarg", "snow", "mountains"],
  },
  {
    id: "ooty",
    name: "Ooty",
    region: "Tamil Nadu, India",
    location: "Nilgiri Hills, Tamil Nadu, India",
    description: "Misty Nilgiri tea hills, calm Pykara Lake shores, and cool eucalyptus mountain air.",
    highlight: "Rolling Nilgiri slopes, emerald tea gardens, and tranquil lakes.",
    coordinates: "11°24'N 76°41'E",
    elevation: "2,240m",
    season: "March – June & Post-Monsoon",
    image_url: "/destinations/ooty.jpg",
    image: "/destinations/ooty.jpg",
    dayImages: ["/destinations/ooty.jpg", "/destinations/ooty-lake.jpg", "/destinations/ooty-train.jpg"],
    category: "Nilgiri Hill Station",
    tag: "Tea Hills & Lakes",
    keywords: ["ooty", "india", "nilgiri", "tamil nadu", "tea", "hills", "lake"],
  },
  {
    id: "munnar",
    name: "Munnar",
    region: "Kerala, India",
    location: "Idukki Hills, Kerala, India",
    description: "Endless sculpted green tea plantations, cool mountain mist, and scenic Western Ghats ridges.",
    highlight: "Sweeping tea estates, crisp hill breeze, and Western Ghats valleys.",
    coordinates: "10°05'N 77°03'E",
    elevation: "1,600m",
    season: "September – May",
    image_url: "/destinations/munnar.jpg",
    image: "/destinations/munnar.jpg",
    dayImages: ["/destinations/munnar.jpg", "/destinations/munnar-tea-plantation.jpg", "/destinations/munnar-mattupetty.jpg"],
    category: "Tea Hill Sanctuary",
    tag: "Tea Gardens",
    keywords: ["munnar", "india", "kerala", "tea", "hills", "nature", "green"],
  },
  {
    id: "darjeeling",
    name: "Darjeeling",
    region: "West Bengal, India",
    location: "Eastern Himalayas, West Bengal, India",
    description: "First sunrise rays over Mount Kanchenjunga, hillside tea estates, and crisp Himalayan air.",
    highlight: "Tiger Hill sunrise above Kanchenjunga and terraced tea gardens.",
    coordinates: "27°02'N 88°15'E",
    elevation: "2,042m",
    season: "March – May & October – December",
    image_url: "/destinations/darjeeling-peaks.jpg",
    image: "/destinations/darjeeling-peaks.jpg",
    dayImages: ["/destinations/darjeeling-peaks.jpg", "/destinations/darjeeling.jpg", "/destinations/darjeeling-tea-garden.jpg"],
    category: "Himalayan Tea Hills",
    tag: "Sunrise & Tea",
    keywords: ["darjeeling", "india", "kanchenjunga", "tea", "sunrise", "himalayas"],
  },
  {
    id: "rishikesh",
    name: "Rishikesh",
    region: "Uttarakhand, India",
    location: "Ganga River Valley, Uttarakhand, India",
    description: "Emerald Himalayan riverbanks, Laxman Jhula suspension bridge, and peaceful evening Ganga Aarti.",
    highlight: "Sacred Ganga foothills, riverside walks, and mountain serenity.",
    coordinates: "30°05'N 78°16'E",
    elevation: "372m",
    season: "February – May & September – November",
    image_url: "/destinations/rishikesh.jpg",
    image: "/destinations/rishikesh.jpg",
    dayImages: ["/destinations/rishikesh.jpg", "/destinations/rishikesh-laxman-jhula.jpg", "/destinations/rishikesh-triveni-ghat.jpg"],
    category: "Riverside Retreat",
    tag: "Ganga & Foothills",
    keywords: ["rishikesh", "india", "uttarakhand", "ganga", "river", "laxman jhula", "yoga"],
  },
];

const INITIAL_BY_ID = new Map(INITIAL_DESTINATIONS.map((d) => [d.id, d]));

export function enrichDestination(
  raw: Partial<DestinationRecord> & { id: string; name: string; region: string; description: string }
): DestinationRecord {
  const seed = INITIAL_BY_ID.get(raw.id);
  const resolvedImage = raw.image_url || raw.image || seed?.image_url || "/destinations/dolomites.jpg";
  return {
    id: raw.id,
    name: raw.name,
    region: raw.region,
    location: raw.location || seed?.location || raw.region,
    description: raw.description,
    highlight: raw.highlight || seed?.highlight || raw.description,
    coordinates: raw.coordinates || seed?.coordinates || "—",
    elevation: raw.elevation || seed?.elevation || "—",
    season: raw.season || seed?.season || "Year-Round",
    image_url: resolvedImage,
    image: resolvedImage,
    dayImages: raw.dayImages ?? seed?.dayImages,
    attractions: Array.isArray(raw.attractions) ? raw.attractions : seed?.attractions || [],
    is_published: raw.is_published !== undefined ? Boolean(raw.is_published) : true,
    is_visible: raw.is_visible !== undefined ? Boolean(raw.is_visible) : true,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
    category: raw.category ?? seed?.category,
    tag: raw.tag ?? seed?.tag,
    distance: raw.distance ?? seed?.distance,
    timing: raw.timing ?? seed?.timing,
    entryFee: raw.entryFee ?? seed?.entryFee,
    bestAngle: raw.bestAngle ?? seed?.bestAngle,
    keywords: raw.keywords ?? seed?.keywords,
  };
}

export function findLocalDestinationById(id: string): DestinationRecord | null {
  return INITIAL_BY_ID.get(id) ?? null;
}

export function resolveDestinationImage(destinationId: string, fallback?: string): string {
  if (fallback && (fallback.startsWith("/api/media/") || fallback.startsWith("http"))) {
    return fallback;
  }
  const seed = INITIAL_BY_ID.get(destinationId);
  return seed?.image_url || fallback || "/destinations/dolomites.jpg";
}

export function resolveItineraryDayImage(
  destinationId: string,
  dayNumber: number,
  explicitImage?: string
): string {
  if (explicitImage && explicitImage.trim() && explicitImage !== "/hero-bg.jpg") {
    return explicitImage;
  }
  const seed = INITIAL_BY_ID.get(destinationId);
  if (seed?.dayImages && seed.dayImages.length > 0) {
    const idx = Math.max(0, Math.min(seed.dayImages.length - 1, dayNumber - 1));
    return seed.dayImages[idx];
  }
  return seed?.image_url || "/destinations/dolomites.jpg";
}

export function searchLocalDestinations(
  query: string,
  source: DestinationRecord[] = INITIAL_DESTINATIONS
): DestinationRecord[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return source;

  const tokens = trimmed.split(/\s+/).filter(Boolean);

  const scored = source
    .map((dest) => {
      const enriched = enrichDestination(dest);
      const haystack = [
        enriched.name,
        enriched.region,
        enriched.location,
        enriched.description,
        enriched.season,
        enriched.category || "",
        enriched.tag || "",
        ...(enriched.keywords || []),
      ]
        .join(" ")
        .toLowerCase();

      let score = 0;
      if (enriched.name.toLowerCase().includes(trimmed)) score += 10;
      if (enriched.region.toLowerCase().includes(trimmed)) score += 6;
      if (enriched.description.toLowerCase().includes(trimmed)) score += 4;

      for (const token of tokens) {
        if (haystack.includes(token)) {
          score += 2;
        }
      }

      return { dest: enriched, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.map((entry) => entry.dest);
}
