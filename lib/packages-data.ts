import type {
  CustomTripRequest,
  PackageDeparture,
  TravelPackage,
  TripQuotation,
} from "./booking-types";
import { findLocalDestinationById } from "./destinations";

function addDaysIso(daysFromNow: number): string {
  const base = new Date();
  base.setUTCHours(0, 0, 0, 0);
  base.setUTCDate(base.getUTCDate() + daysFromNow);
  return base.toISOString().slice(0, 10);
}

function addDaysTimestamp(daysFromNow: number): string {
  const base = new Date();
  base.setUTCDate(base.getUTCDate() + daysFromNow);
  return base.toISOString();
}

function buildDepartures(
  packageId: string,
  durationNights: number
): PackageDeparture[] {
  return [
    {
      id: `${packageId}-dep-1`,
      package_id: packageId,
      departure_date: addDaysIso(14),
      return_date: addDaysIso(14 + durationNights),
      total_slots: 10,
      booked_slots: 3,
      is_available: true,
    },
    {
      id: `${packageId}-dep-2`,
      package_id: packageId,
      departure_date: addDaysIso(28),
      return_date: addDaysIso(28 + durationNights),
      total_slots: 8,
      booked_slots: 2,
      is_available: true,
    },
    {
      id: `${packageId}-dep-3`,
      package_id: packageId,
      departure_date: addDaysIso(42),
      return_date: addDaysIso(42 + durationNights),
      total_slots: 6,
      booked_slots: 6, // Sold-out date for realistic availability validation
      is_available: false,
    },
    {
      id: `${packageId}-dep-4`,
      package_id: packageId,
      departure_date: addDaysIso(60),
      return_date: addDaysIso(60 + durationNights),
      total_slots: 12,
      booked_slots: 0,
      is_available: true,
    },
  ];
}

export function createSeedPackages(): TravelPackage[] {
  const pkg1Id = "11111111-1111-4111-8111-111111111101";
  const pkg2Id = "11111111-1111-4111-8111-111111111102";
  const pkg3Id = "11111111-1111-4111-8111-111111111103";
  const pkg4Id = "11111111-1111-4111-8111-111111111104";
  const pkg5Id = "11111111-1111-4111-8111-111111111105";

  return [
    {
      id: pkg1Id,
      slug: "taj-mahal-agra-royal-heritage",
      destination_id: "taj-mahal",
      destination_name: "Taj Mahal & Agra",
      destination_region: "Agra, Uttar Pradesh, India",
      title: "Royal Sunrise & Moonlight Agra Odyssey",
      subtitle: "Private dawn sanctuary access, Agra Fort & Mehtab Bagh",
      summary:
        "Experience the ivory marble splendor of the Taj Mahal at first dawn light, paired with private Mughal heritage walks, artisan pietra dura ateliers, and sunset views across the Yamuna River.",
      duration_days: 3,
      duration_nights: 2,
      price_per_person: 28500,
      currency: "INR",
      max_guests_per_booking: 8,
      tax_rate_percent: 5,
      group_discount_threshold: 4,
      group_discount_percent: 5,
      image_url: "/tanarch-taj.jpg",
      gallery_images: [
        "/tanarch-taj.jpg",
        "/destinations/agra-fort.jpg",
        "/destinations/mehtab-bagh.jpg",
        "/destinations/fatehpur-sikri.jpg",
      ],
      accommodation_details:
        "2 nights at a 5-star Mughal garden heritage hotel within 1.5 km of Taj East Gate, including daily breakfast.",
      transportation_details:
        "Private AC chauffeured SUV for all Agra, Mehtab Bagh, and Fatehpur Sikri excursions plus station/hotel pickup.",
      cancellation_policy:
        "Full refund 14+ days before departure; 50% refund between 7–13 days; non-refundable within 7 days of travel.",
      inclusions: [
        "2 nights luxury heritage suite accommodation with breakfast",
        "Private AC chauffeured SUV throughout Agra & Fatehpur Sikri",
        "Skip-the-line Monument Entry Tickets (Taj Mahal & Agra Fort)",
        "Licensed Mughal architectural historian guide",
        "Sunset riverfront tea ritual at Mehtab Bagh",
      ],
      exclusions: [
        "Domestic or international flights / express train tickets",
        "Personal shopping, tips, and lunches not listed",
        "Travel insurance & camera drone permits (prohibited at Taj Mahal)",
      ],
      optional_addons: [
        {
          id: "addon-agra-photo",
          name: "Private Sunrise Fine-Art Photographer",
          description: "2-hour dawn portrait & editorial shoot around Mehtab Bagh & Taj avenues.",
          price: 6500,
          pricingMode: "per_booking",
        },
        {
          id: "addon-agra-dinner",
          name: "Rooftop Mughal Tasting Dinner",
          description: "Five-course candlelit dinner overlooking distant illuminated Taj spires.",
          price: 3200,
          pricingMode: "per_person",
        },
      ],
      itinerary: [
        {
          day: 1,
          title: "Imperial Sandstone & Sadar Lanterns",
          timeOfDay: "Afternoon → Dusk",
          timeLabel: "Afternoon → Dusk",
          image: "/destinations/agra-fort.jpg",
          imageAlt: "Agra Fort red sandstone citadel in golden light",
          activities: [
            "Private pickup in Agra and check-in to your heritage sanctuary.",
            "Guided afternoon walk through Agra Fort and Musamman Burj.",
            "Evening marble-inlay workshop visit and brass lantern stroll at Sadar Bazaar.",
          ],
          activity:
            "Check-in, guided Agra Fort tour, and evening artisan craft exploration.",
          atmosphere: "Warm terracotta sandstone & lantern twilight",
          photoTip: "Frame the distant Taj silhouette from Musamman Burj balcony at 5:30 PM.",
        },
        {
          day: 2,
          title: "Dawn Reflection & Mehtab Bagh Twilight",
          timeOfDay: "Sunrise → Sunset",
          timeLabel: "Sunrise → Sunset",
          image: "/tanarch-taj.jpg",
          imageAlt: "Taj Mahal reflected in the dawn pool",
          activities: [
            "05:45 AM East Gate entry for first-light access along the central reflection pool.",
            "Midday visit to Queen Nur Jahan's Itmad-ud-Daulah (Baby Taj).",
            "Golden hour riverfront tea across the Yamuna at Mehtab Bagh gardens.",
          ],
          activity: "Sunrise Taj Mahal entry, Baby Taj visit, and Mehtab Bagh sunset.",
          atmosphere: "Rose-gold marble dawn to violet twilight",
          photoTip: "Use wide symmetrical composition from the central marble bench before 6:30 AM.",
        },
        {
          day: 3,
          title: "Fatehpur Sikri Imperial Citadel",
          timeOfDay: "Morning → Midday",
          timeLabel: "Morning → Midday",
          image: "/destinations/fatehpur-sikri.jpg",
          imageAlt: "Fatehpur Sikri Buland Darwaza courtyard",
          activities: [
            "Morning excursion to Emperor Akbar's red sandstone capital at Fatehpur Sikri.",
            "Explore Buland Darwaza and Diwan-i-Khas white marble courtyards.",
            "Private return transfer after curated departure lunch.",
          ],
          activity: "Fatehpur Sikri excursion and departure transfer.",
          atmosphere: "Crushed sandstone courtyards in crisp morning air",
          photoTip: "Capture rhythmic archways inside Panch Mahal with morning side shadows.",
        },
      ],
      departures: buildDepartures(pkg1Id, 2),
      publish_status: "published",
      is_active: true,
    },
    {
      id: pkg2Id,
      slug: "kyoto-arashiyama-sakura-sanctuary",
      destination_id: "kyoto",
      destination_name: "Kyoto Arashiyama",
      destination_region: "Kansai, Japan",
      title: "Kyoto Sakura & Lantern Sanctuary",
      subtitle: "Private ryokan stay, cedar groves & tea villa immersion",
      summary:
        "Step into quiet Kyoto lanes framed by weeping cherry blossoms, moss gardens, private Uji matcha ceremonies, and early-dawn bamboo sanctuary walks before daytime crowds arrive.",
      duration_days: 4,
      duration_nights: 3,
      price_per_person: 94000,
      currency: "INR",
      max_guests_per_booking: 6,
      tax_rate_percent: 5,
      group_discount_threshold: 4,
      group_discount_percent: 5,
      image_url: "/tripora-kyoto.jpg",
      gallery_images: [
        "/tripora-kyoto.jpg",
        "/tripora-culture.jpg",
        "/frames/ezgif-frame-001.webp",
      ],
      accommodation_details:
        "3 nights boutique wooden Machiya & cedar-bath Ryokan suite in Arashiyama / Higashiyama with kaiseki breakfast.",
      transportation_details:
        "Private Kansai station pickup, local chauffeur days, and prepaid regional rail & temple corridor passes.",
      cancellation_policy:
        "Free rescheduling up to 21 days prior; 50% refund 10–20 days prior; non-refundable within 10 days of arrival.",
      inclusions: [
        "3 nights boutique Machiya or Ryokan suite with kaiseki breakfast",
        "Private Kansai cultural concierge & IC travel pass",
        "Early-morning Arashiyama cedar & bamboo forest guided walk",
        "Private Uji ceremonial tea pavilion tasting",
        "All temple gardens & heritage pavilion admissions",
      ],
      exclusions: [
        "International airfare & Japan tourist visa fees",
        "Shinkansen bullet train upgrades outside Kansai",
        "Personal travel insurance & evening gratuity",
      ],
      optional_addons: [
        {
          id: "addon-kyoto-kimono",
          name: "Artisan Silk Kimono Fitting & Rickshaw",
          description: "Bespoke kimono dressing with scenic dusk rickshaw ride in Gion.",
          price: 8900,
          pricingMode: "per_person",
        },
        {
          id: "addon-kyoto-kaiseki",
          name: "Private Riverside Kaiseki Dining",
          description: "Nine-course seasonal tasting menu in a hidden Higashiyama villa.",
          price: 11500,
          pricingMode: "per_person",
        },
      ],
      itinerary: [
        {
          day: 1,
          title: "Lantern Streets of Higashiyama",
          timeOfDay: "Afternoon → Twilight",
          timeLabel: "Afternoon → Twilight",
          image: "/tripora-kyoto.jpg",
          imageAlt: "Kyoto street illuminated by warm lanterns at twilight",
          activities: [
            "Arrival into Kyoto and private transfer to your wooden machiya residence.",
            "Quiet dusk stroll through Ninenzaka stone steps and cherry blossom lanes.",
          ],
          activity: "Check-in and twilight Higashiyama lantern walk.",
          atmosphere: "Warm paper lantern amber & sakura mist",
          photoTip: "Shoot slow-shutter street reflections right after dusk rainfall.",
        },
        {
          day: 2,
          title: "First-Light Arashiyama & Tea Villa",
          timeOfDay: "Dawn → Evening",
          timeLabel: "Dawn → Evening",
          image: "/tripora-culture.jpg",
          imageAlt: "Traditional Kyoto tea house veranda surrounded by cherry blossoms",
          activities: [
            "6:00 AM private guided entrance into quiet bamboo & cedar groves.",
            "Private matcha ceremony inside an Edo-period tea villa veranda.",
          ],
          activity: "Early bamboo grove immersion and ceremonial tea experience.",
          atmosphere: "Silent emerald stalks and crisp cedar air",
          photoTip: "Frame tall bamboo diagonals looking up toward morning mist.",
        },
        {
          day: 3,
          title: "Philosopher's Path & Secret Moss Courtyards",
          timeOfDay: "Morning → Sunset",
          timeLabel: "Morning → Sunset",
          image: "/frames/ezgif-frame-001.webp",
          imageAlt: "Scenic Kyoto blossom mountain vista",
          activities: [
            "Guided cycling or walking exploration along canal sakura alleys.",
            "Exclusive late-afternoon courtyard sitting at a Zen dry rock garden.",
          ],
          activity: "Canal blossoms walk and private Zen garden sitting.",
          atmosphere: "Meditative stone stillness and drifting petals",
          photoTip: "Use low aperture along the canal bridge for petal foreground bokeh.",
        },
        {
          day: 4,
          title: "Morning Market & Departure Reflection",
          timeOfDay: "Morning → Midday",
          timeLabel: "Morning → Midday",
          image: "/tripora-kyoto.jpg",
          imageAlt: "Kyoto morning courtyard",
          activities: [
            "Curated Nishiki culinary tasting and handcrafted ceramics visit.",
            "Private departure transfer to Kyoto Station.",
          ],
          activity: "Nishiki craft stroll and private departure transfer.",
          atmosphere: "Calm morning warmth",
          photoTip: "Capture steam and wooden storefronts in morning sidelight.",
        },
      ],
      departures: buildDepartures(pkg2Id, 3),
      publish_status: "published",
      is_active: true,
    },
    {
      id: pkg3Id,
      slug: "dolomites-alpine-amber-expedition",
      destination_id: "dolomites",
      destination_name: "Dolomites",
      destination_region: "Northern Alps, Italy",
      title: "Dolomites Alpenglow Sanctuary",
      subtitle: "High-altitude rifugio stays, turquoise lakes & golden passes",
      summary:
        "Traverse Italy's dramatic limestone cathedral peaks from Lago di Braies to Seceda ridgelines, timed around Enrosadira alpine sunset glow with private mountain guides.",
      duration_days: 5,
      duration_nights: 4,
      price_per_person: 128000,
      currency: "INR",
      max_guests_per_booking: 6,
      tax_rate_percent: 5,
      group_discount_threshold: 4,
      group_discount_percent: 5,
      image_url: "/destinations/dolomites.jpg",
      gallery_images: [
        "/destinations/dolomites.jpg",
        "/tripora-swiss.jpg",
        "/travel-poster.jpg",
      ],
      accommodation_details:
        "4 nights in luxury timber alpine chalets across Val Gardena and Cortina with thermal spa access.",
      transportation_details:
        "Dedicated 4x4 alpine SUV from Venice Marco Polo or Bolzano plus all mountain pass & cable car tickets.",
      cancellation_policy:
        "Full refund up to 21 days prior; 50% refund 14–20 days prior; weather-impacted lifts rescheduled free.",
      inclusions: [
        "4 nights alpine boutique chalet & historic mountain lodge stays",
        "Private 4x4 alpine transfers from Venice or Bolzano",
        "Seceda, Alpe di Siusi & Tre Cime cable car mountain passes",
        "Dedicated IFMGA alpine ridge guide",
      ],
      exclusions: [
        "Schengen visa & international flights into Italy",
        "Mountaineering rentals if requested off-season",
      ],
      optional_addons: [
        {
          id: "addon-dolomites-heli",
          name: "Scenic Alpine Ridge Helicopter Flight",
          description: "25-minute private flight around Tre Cime di Lavaredo spires.",
          price: 38000,
          pricingMode: "per_booking",
        },
      ],
      itinerary: [
        {
          day: 1,
          title: "Val Gardena Arrival & Meadow Dusk",
          timeOfDay: "Afternoon → Sunset",
          timeLabel: "Afternoon → Sunset",
          image: "/destinations/dolomites.jpg",
          imageAlt: "Dolomites limestone peaks at alpine sunset",
          activities: [
            "Private transfer into Ortisei and check-in to your timber chalet.",
            "Sunset ridge walk watching limestone cliffs ignite with rose Enrosadira light.",
          ],
          activity: "Arrival transfer and Enrosadira ridge orientation.",
          atmosphere: "Crisp pine valleys & glowing amber spires",
          photoTip: "Stay 25 minutes past sunset for purple-pink alpine shadow contrast.",
        },
        {
          day: 2,
          title: "Seceda Ridgeline & Alpe di Siusi",
          timeOfDay: "Dawn → Evening",
          timeLabel: "Dawn → Evening",
          image: "/tripora-swiss.jpg",
          imageAlt: "High alpine lake and meadow under soft twilight",
          activities: [
            "First ascent cable car to Seceda dramatic jagged crest.",
            "Traverse high pasture huts with South Tyrolean hearth lunch.",
          ],
          activity: "Seceda ridge traverse and meadow hut lunch.",
          atmosphere: "High sky ridgelines at 2,450m",
          photoTip: "Use a 24mm lens along the curved ridge edge facing Odle peaks.",
        },
      ],
      departures: buildDepartures(pkg3Id, 4),
      publish_status: "published",
      is_active: true,
    },
    {
      id: pkg4Id,
      slug: "erg-chebbi-sahara-dune-camp",
      destination_id: "sahara",
      destination_name: "Erg Chebbi",
      destination_region: "Merzouga, Morocco",
      title: "Erg Chebbi Desert & Starlight Camp",
      subtitle: "Private luxury desert tents, dune ridges & amber twilight",
      summary:
        "Journey deep into Morocco's towering terracotta dunes for sunset camel caravans, Amazigh fire-cooked feasts under crystal Milky Way skies, and silent sunrise over Erg Chebbi.",
      duration_days: 3,
      duration_nights: 2,
      price_per_person: 62000,
      currency: "INR",
      max_guests_per_booking: 10,
      tax_rate_percent: 5,
      group_discount_threshold: 4,
      group_discount_percent: 5,
      image_url: "/destinations/erg-chebbi.jpg",
      gallery_images: [
        "/destinations/erg-chebbi.jpg",
        "/destinations/sahara-twilight.jpg",
        "/destinations/sahara-dawn.jpg",
      ],
      accommodation_details:
        "2 nights in private heated Sahara glamping suites with en-suite bath, handwoven rugs, and dune terrace.",
      transportation_details:
        "Private 4x4 desert Land Cruiser transfers in Merzouga plus sunset camel caravan ridge escort.",
      cancellation_policy:
        "Full refund 14+ days before departure; date shifts allowed up to 7 days prior.",
      inclusions: [
        "2 nights private heated luxury desert tented pavilion",
        "Sunset dune caravan & 4x4 Sahara sand transfer",
        "Private Berber acoustic dinner & stargazing telescope setup",
        "All camp breakfasts and multi-course dinners",
      ],
      exclusions: [
        "International flights to Marrakech or Errachidia",
        "Personal travel insurance",
      ],
      optional_addons: [
        {
          id: "addon-sahara-quad",
          name: "Guided Sunrise Dune Buggy Excursion",
          description: "2-hour private desert ridge expedition with sandboarding.",
          price: 7500,
          pricingMode: "per_person",
        },
      ],
      itinerary: [
        {
          day: 1,
          title: "Golden Dunes & Firelight Camp",
          timeOfDay: "Golden Hour → Midnight",
          timeLabel: "Golden Hour → Midnight",
          image: "/destinations/erg-chebbi.jpg",
          imageAlt: "Erg Chebbi sculpted desert dunes",
          activities: [
            "Desert 4x4 welcome in Merzouga and golden-hour trek onto the high crest.",
            "Lantern-lit camp arrival, mint tea, and celestial night sky viewing.",
          ],
          activity: "Dune ridge sunset arrival and private desert feast.",
          atmosphere: "Terracotta sand crests under deep indigo skies",
          photoTip: "Capture sharp windward dune shadow lines 30 minutes before sunset.",
        },
        {
          day: 2,
          title: "Khamlia Oasis & Velvet Twilight",
          timeOfDay: "Sunrise → Twilight",
          timeLabel: "Sunrise → Twilight",
          image: "/destinations/sahara-twilight.jpg",
          imageAlt: "Sahara dunes glowing under twilight camp lanterns",
          activities: [
            "Private sunrise coffee on a quiet dune amphitheater.",
            "Afternoon excursion to desert oasis gardens and desert fossil plateaus.",
          ],
          activity: "Sunrise over dunes and oasis exploration.",
          atmosphere: "Silky violet horizon & glowing lantern dunes",
          photoTip: "Set tripod for long-exposure lantern trails outside camp.",
        },
      ],
      departures: buildDepartures(pkg4Id, 2),
      publish_status: "published",
      is_active: true,
    },
    {
      id: pkg5Id,
      slug: "paris-sakura-twilight-collection",
      destination_id: "paris",
      destination_name: "Paris",
      destination_region: "Île-de-France, France",
      title: "Paris Sakura & Seine Twilight Edit",
      subtitle: "Saint-Germain boutique hotel, Seine cruise & blossom walks",
      summary:
        "Designed for unhurried architectural romance: blossom-lined Left Bank cafés, after-hours Louvre curation, Champagne river twilight, and private chauffeur pickups.",
      duration_days: 4,
      duration_nights: 3,
      price_per_person: 112000,
      currency: "INR",
      max_guests_per_booking: 6,
      tax_rate_percent: 5,
      group_discount_threshold: 4,
      group_discount_percent: 5,
      image_url: "/tripora-paris.jpg",
      gallery_images: [
        "/tripora-paris.jpg",
        "/destinations/paris-cafe.jpg",
        "/frames/ezgif-frame-078.webp",
      ],
      accommodation_details:
        "3 nights in a 5-star Left Bank Saint-Germain boutique suite with artisanal Parisian breakfast.",
      transportation_details:
        "Airport/Eurostar chauffeur pickup, private wooden Seine twilight boat charter, and museum priority access.",
      cancellation_policy:
        "Full refund 21+ days before departure; 50% refund 10–20 days prior; museum passes non-refundable once issued.",
      inclusions: [
        "3 nights 5-star Left Bank boutique hotel with French breakfast",
        "Private Seine twilight wooden boat charter",
        "Timed priority entry to Louvre & Musee d'Orsay",
        "Private Montmartre architectural photographer walk",
      ],
      exclusions: [
        "Flights, Schengen visa & city tourist tax",
        "Evening dining beyond curated welcome dinner",
      ],
      optional_addons: [
        {
          id: "addon-paris-chauffeur",
          name: "Full-Day Mercedes V-Class Chauffeur",
          description: "Dedicated driver for Versailles or hidden Parisian quarters.",
          price: 22000,
          pricingMode: "per_booking",
        },
      ],
      itinerary: [
        {
          day: 1,
          title: "Champ de Mars Blossoms & Iron Lace Dusk",
          timeOfDay: "Afternoon → Twilight",
          timeLabel: "Afternoon → Twilight",
          image: "/tripora-paris.jpg",
          imageAlt: "Paris spring cherry blossoms framing Eiffel Tower",
          activities: [
            "Check-in along Rue Jacob and blossom stroll past Trocadero gardens.",
            "Twilight private Seine cruise as iron-lace tower sparkles begin.",
          ],
          activity: "Left Bank arrival and sparkling Seine twilight boat.",
          atmosphere: "Blush blossom canopies and indigo river reflections",
          photoTip: "Shoot from Square Rapp or Pont Bir-Hakeim during blue hour.",
        },
        {
          day: 2,
          title: "Montmartre Cafes & Orsay Light",
          timeOfDay: "Morning → Sunset",
          timeLabel: "Morning → Sunset",
          image: "/destinations/paris-cafe.jpg",
          imageAlt: "Atmospheric Paris terrace cafe at sunset",
          activities: [
            "Morning espresso tasting on cobbled Montmartre terraces.",
            "Curated Impressionist tour at Musee d'Orsay.",
          ],
          activity: "Cafe terrace morning and Orsay private visit.",
          atmosphere: "Golden limestone balconies & warm espresso glow",
          photoTip: "Use the Orsay clock face window at 4 PM for silhouetted Seine frames.",
        },
      ],
      departures: buildDepartures(pkg5Id, 3),
      publish_status: "published",
      is_active: true,
    },
  ];
}

export function createSeedCustomRequestsAndQuotes(): {
  requests: CustomTripRequest[];
  quotations: TripQuotation[];
} {
  const kyoto = findLocalDestinationById("kyoto")!;
  const dolomites = findLocalDestinationById("dolomites")!;
  const paris = findLocalDestinationById("paris")!;

  const req1Id = "22222222-2222-4222-8222-222222222101";
  const quote1Id = "33333333-3333-4333-8333-333333333101";

  const req2Id = "22222222-2222-4222-8222-222222222102";
  const quote2Id = "33333333-3333-4333-8333-333333333102";

  const req3Id = "22222222-2222-4222-8222-222222222103";

  const quote1: TripQuotation = {
    id: quote1Id,
    request_id: req1Id,
    destination_id: "kyoto",
    version: 1,
    title: "Bespoke Kyoto Autumn Tea & Temple Retreat (Owner Quotation)",
    currency: "INR",
    travellers_count: 2,
    per_person_price: 61950,
    tax_rate_percent: 5,
    cost_breakdown: [
      { label: "3 Nights Private Arashiyama Ryokan Suite", category: "Accommodation", amount: 68000 },
      { label: "Private Chauffeur & Kansai Transfers", category: "Transportation", amount: 22000 },
      { label: "Tea Master Ceremony & Bamboo Early Access", category: "Activities & Sightseeing", amount: 28000 },
      { label: "Permits & Dedicated Cultural Concierge", category: "Guide & Other Services", amount: 6000 },
    ],
    subtotal_amount: 124000,
    discount_amount: 6000,
    tax_amount: 5900,
    agreed_price: 123900,
    payment_terms: "Reservation confirmed upon booking; payment collected once online checkout is enabled.",
    inclusions: [
      "Private cedar-tub ryokan suite for 2 travellers",
      "Daily kaiseki breakfast & private tea ceremony",
      "Dedicated English/Japanese guide for all 3 days",
    ],
    exclusions: [
      "International flights & visa fees",
      "Personal meals outside curated kaiseki experiences",
    ],
    optional_addons: [
      {
        id: "addon-custom-kyoto-photo",
        name: "Twilight Editorial Portrait Session",
        description: "90-minute fine-art portrait shoot along Gion lantern alleys.",
        price: 9500,
        pricingMode: "per_booking",
      },
    ],
    owner_notes:
      "Prepared specifically around quiet pre-dawn entry into Arashiyama bamboo groves and your preferred tea villa rhythm. Approved and valid for 14 days.",
    valid_until: addDaysTimestamp(14),
    owner_approved: true,
    status: "sent",
    sent_at: new Date(Date.now() - 43200_000).toISOString(),
    accepted_at: null,
    created_at: new Date().toISOString(),
  };

  const quote2: TripQuotation = {
    id: quote2Id,
    request_id: req2Id,
    destination_id: "dolomites",
    version: 1,
    title: "Custom Dolomites Enrosadira Photo Expedition (Accepted Quote)",
    currency: "INR",
    travellers_count: 2,
    per_person_price: 84000,
    tax_rate_percent: 5,
    cost_breakdown: [
      { label: "4 Nights Val Gardena Alpine Chalet", category: "Accommodation", amount: 98000 },
      { label: "Private 4x4 Mountain Pass Transport", category: "Transportation", amount: 34000 },
      { label: "Alpine Photo Guide & Cable Car Passes", category: "Activities & Sightseeing", amount: 28000 },
    ],
    subtotal_amount: 160000,
    discount_amount: 0,
    tax_amount: 8000,
    agreed_price: 168000,
    payment_terms: "Agreed quotation ready for direct booking reservation.",
    inclusions: [
      "4 nights boutique chalet stay with alpine spa",
      "All mountain lift passes & private ridge guide",
      "Sunrise transport to Lago di Braies & Seceda",
    ],
    exclusions: [
      "Flights into Venice Marco Polo / Bolzano",
      "Travel insurance",
    ],
    optional_addons: [
      {
        id: "addon-custom-dolomites-transfer",
        name: "Venice Private Mercedes Arrival Transfer",
        description: "Door-to-door scenic mountain transfer from Venice airport.",
        price: 16000,
        pricingMode: "per_booking",
      },
    ],
    owner_notes:
      "You accepted this owner-approved custom quotation on your trip thread. Proceed to enter traveller details and finalize your booking reservation.",
    valid_until: addDaysTimestamp(21),
    owner_approved: true,
    status: "accepted",
    accepted_at: new Date(Date.now() - 3600_000).toISOString(),
    created_at: new Date(Date.now() - 86400_000).toISOString(),
  };

  const requests: CustomTripRequest[] = [
    {
      id: req1Id,
      request_reference: "CTQ-2026-DEMO01",
      visitor_id: "demo-showcase",
      destination_id: "kyoto",
      destination_name: kyoto.name,
      destination_image: kyoto.image_url,
      title: "Kyoto Quiet Sanctuary & Tea Villas",
      contact_name: "Showcase Explorer",
      contact_email: "showcase@tripora.travel",
      contact_phone: "+91 9800000001",
      travel_mood: "Quiet lantern photography & ceremonial tea",
      preferred_start_date: addDaysIso(21),
      preferred_end_date: addDaysIso(24),
      days_count: 3,
      travelers_count: 2,
      accommodation_preference: "Traditional Cedar-Bath Ryokan",
      transport_preference: "Private Kansai Chauffeur",
      activities_summary: "Pre-dawn bamboo walk & Uji matcha pavilion",
      estimated_budget: 130000,
      itinerary: {
        title: "Kyoto Arashiyama: Quiet Sanctuary & Atmospheric Light",
        subtitle: "3-day bespoke route curated with Tripora Concierge",
        destinationId: "kyoto",
        destinationName: kyoto.name,
        travelMood: "Quiet lantern photography & ceremonial tea",
        bestWindow: kyoto.season,
        pacing: "Unrushed & Contemplative",
        highlights: [
          "Pre-dawn Arashiyama cedar walk before crowds arrive",
          "Private matcha ceremony on traditional tea veranda",
        ],
        days: [
          {
            day: 1,
            title: "Lantern Walk & Private Ryokan Arrival",
            timeOfDay: "Dusk → Night",
            timeLabel: "Dusk → Night",
            image: "/tripora-kyoto.jpg",
            imageAlt: "Kyoto lantern alley in twilight",
            activities: [
              "Private Kyoto arrival transfer and cedar bath welcome.",
              "Dusk walk across quiet lantern-lit stone pathways.",
            ],
            activity: "Arrival check-in and twilight lane walk.",
            atmosphere: "Soft lantern glow at dusk",
            photoTip: "Keep ISO low on tripod for wet stone lantern reflections.",
          },
          {
            day: 2,
            title: "Dawn Cedar Forest & Tea Pavilion",
            timeOfDay: "Sunrise → Sunset",
            timeLabel: "Sunrise → Sunset",
            image: "/tripora-culture.jpg",
            imageAlt: "Traditional tea house garden veranda",
            activities: [
              "Early access along Arashiyama bamboo sanctuary.",
              "Private Uji tea ceremony overlooking blossom garden.",
            ],
            activity: "Bamboo sanctuary walk and tea tasting.",
            atmosphere: "Serene cedar stillness",
            photoTip: "Shoot through shoji veranda doors toward sunlit courtyard.",
          },
        ],
        packingNotes: ["Layered merino wrap", "Fast prime lens"],
        generatedBy: "tripora-owner-concierge",
        generatedAt: new Date().toISOString(),
      },
      special_notes: "Prefer ground-floor ryokan room near garden courtyard.",
      status: "sent",
      owner_approved: true,
      is_demo_seed: true,
      created_at: new Date(Date.now() - 86400_000).toISOString(),
      quotation: quote1,
    },
    {
      id: req2Id,
      request_reference: "CTQ-2026-DEMO02",
      visitor_id: "demo-showcase",
      destination_id: "dolomites",
      destination_name: dolomites.name,
      destination_image: dolomites.image_url,
      title: "Dolomites Ridge & Lake Photo Circuit",
      contact_name: "Showcase Explorer",
      contact_email: "showcase@tripora.travel",
      contact_phone: "+91 9800000002",
      travel_mood: "Alpine golden hour photography",
      preferred_start_date: addDaysIso(35),
      preferred_end_date: addDaysIso(39),
      days_count: 4,
      travelers_count: 2,
      accommodation_preference: "Boutique Alpine Timber Chalet",
      transport_preference: "Private 4x4 Mountain Transfers",
      activities_summary: "Sunrise Lago di Braies & Seceda ridge traverse",
      estimated_budget: 175000,
      itinerary: {
        title: "Dolomites: Cinematic Light & Alpine Passes",
        subtitle: "Custom 4-night mountain photography itinerary",
        destinationId: "dolomites",
        destinationName: dolomites.name,
        travelMood: "Alpine golden hour photography",
        bestWindow: dolomites.season,
        pacing: "Golden-Hour Timed",
        highlights: [
          "Sunrise boats on Lago di Braies",
          "Seceda & Alpe di Siusi golden ridge walks",
        ],
        days: [
          {
            day: 1,
            title: "Seceda Peaks at Alpenglow",
            timeOfDay: "Afternoon → Sunset",
            timeLabel: "Afternoon → Sunset",
            image: "/destinations/dolomites.jpg",
            imageAlt: "Dolomites peaks glowing in amber light",
            activities: [
              "High alpine cable car ascent to Seceda ridge.",
              "Golden-hour photography facing limestone spires.",
            ],
            activity: "Seceda ridge ascent & amber light session.",
            atmosphere: "Dramatic alpine amber light",
            photoTip: "Bracket exposures as warm light hits western peak walls.",
          },
          {
            day: 2,
            title: "Glacial Lake Morning Reflection",
            timeOfDay: "Dawn → Midday",
            timeLabel: "Dawn → Midday",
            image: "/tripora-swiss.jpg",
            imageAlt: "Clear alpine mountain lake reflection",
            activities: [
              "Calm pre-dawn reflection session by lake boathouse.",
              "Scenic mountain pass loop to Passo Gardena.",
            ],
            activity: "Dawn lake reflection and alpine pass drive.",
            atmosphere: "Still turquoise waters in crisp air",
            photoTip: "Use polarizer to deepen alpine reflection clarity.",
          },
        ],
        packingNotes: ["Compact travel tripod", "Windproof shell"],
        generatedBy: "tripora-owner-concierge",
        generatedAt: new Date(Date.now() - 172800_000).toISOString(),
      },
      special_notes: "Need early pre-dawn departure vehicle daily.",
      status: "accepted",
      owner_approved: true,
      is_demo_seed: true,
      created_at: new Date(Date.now() - 172800_000).toISOString(),
      quotation: quote2,
    },
    {
      id: req3Id,
      request_reference: "CTQ-2026-DEMO03",
      visitor_id: "demo-showcase",
      destination_id: "paris",
      destination_name: paris.name,
      destination_image: paris.image_url,
      title: "Paris Blossom Bistro & Louvre Private Request",
      contact_name: "Showcase Explorer",
      contact_email: "showcase@tripora.travel",
      contact_phone: "+91 9800000003",
      travel_mood: "Spring twilight romantic escape",
      preferred_start_date: addDaysIso(50),
      preferred_end_date: addDaysIso(54),
      days_count: 4,
      travelers_count: 2,
      accommodation_preference: "5-Star Left Bank Boutique Hotel",
      transport_preference: "Private Chauffeur & Seine Boat",
      activities_summary: "Montmartre photo walk & Louvre private entry",
      estimated_budget: 160000,
      itinerary: {
        title: "Paris: Spring Blossom Boulevards",
        subtitle: "Pending owner quotation review",
        destinationId: "paris",
        destinationName: paris.name,
        travelMood: "Spring twilight romantic escape",
        bestWindow: paris.season,
        pacing: "Balanced Cinematic Flow",
        highlights: [
          "Private Left Bank cafe & riverside stroll",
          "Cherry blossom avenues near Trocadero",
        ],
        days: [
          {
            day: 1,
            title: "Twilight Blossoms & Left Bank Walk",
            timeOfDay: "Afternoon → Twilight",
            timeLabel: "Afternoon → Twilight",
            image: "/tripora-paris.jpg",
            imageAlt: "Paris spring cherry blossoms",
            activities: [
              "Private check-in near Saint-Germain.",
              "Sunset stroll along blossom riverbanks.",
            ],
            activity: "Boutique check-in and twilight walk.",
            atmosphere: "Soft spring pink dusk",
            photoTip: "Frame blossoms with ironwork balconies in soft blue hour.",
          },
        ],
        packingNotes: ["Evening trench coat", "Walking shoes"],
        generatedBy: "tripora-rule-engine-v1",
        generatedAt: new Date().toISOString(),
      },
      special_notes: "Waiting for owner hotel availability & custom quote.",
      status: "under_review",
      owner_approved: false,
      is_demo_seed: true,
      created_at: new Date(Date.now() - 43200_000).toISOString(),
      quotation: null,
    },
  ];

  return { requests, quotations: [quote1, quote2] };
}
