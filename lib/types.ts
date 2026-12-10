export interface DestinationRecord {
  id: string;
  name: string;
  region: string;
  location: string;
  description: string;
  highlight: string;
  coordinates: string;
  elevation: string;
  season: string;
  image_url: string;
  image?: string;
  dayImages?: [string, string, string];
  attractions?: string[];
  is_published?: boolean;
  is_visible?: boolean;
  created_at?: string;
  updated_at?: string;
  // Optional metadata preserved from existing frontend components
  category?: string;
  tag?: string;
  distance?: string;
  timing?: string;
  entryFee?: string;
  bestAngle?: string;
  keywords?: string[];
}

export interface FavoriteRecord {
  id: string;
  visitor_id: string;
  destination_id: string;
  created_at: string;
  destination?: DestinationRecord;
}

export interface ItineraryPlaceHighlight {
  name: string;
  description: string;
  image: string;
  imageAlt?: string;
}

export interface ItineraryDay {
  day: number;
  title: string;
  timeOfDay: string;
  timeLabel?: string;
  image?: string;
  imageAlt?: string;
  places?: ItineraryPlaceHighlight[];
  activities?: string[];
  activity: string;
  atmosphere: string;
  photoTip: string;
}

export interface TripItinerary {
  title: string;
  subtitle: string;
  destinationId: string;
  destinationName: string;
  travelMood: string;
  bestWindow: string;
  pacing: string;
  highlights: string[];
  days: ItineraryDay[];
  packingNotes: string[];
  generatedBy: string;
  generatedAt: string;
}

export interface TripRecord {
  id: string;
  visitor_id: string;
  destination_id: string;
  travel_mood: string;
  itinerary: TripItinerary;
  created_at: string;
  destination?: DestinationRecord;
}

export interface SaveStatus {
  saved: boolean;
  storage: "supabase" | "local";
  message: string;
}
