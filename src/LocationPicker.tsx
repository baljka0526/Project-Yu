import type { MapLocation } from "./lib/map-location";
import type { RestaurantSuggestion } from "./lib/repository";
import { GoogleLocationPicker } from "./GoogleLocationPicker";
import { OpenStreetMapPicker } from "./OpenStreetMapPicker";

export type PickerPlace = RestaurantSuggestion & { latitude: number | null; longitude: number | null };
export type LocationPickerProps = {
  initial: MapLocation | null;
  initialQuery: string;
  onPick: (point: MapLocation, place?: PickerPlace) => void;
};

export function LocationPicker(props: LocationPickerProps) {
  const demoKey = import.meta.env.DEV ? import.meta.env.VITE_GOOGLE_PLACES_DEMO_KEY?.trim() : undefined;
  const placesKey = demoKey || import.meta.env.VITE_GOOGLE_PLACES_API_KEY?.trim();
  if (placesKey) return <OpenStreetMapPicker {...props} googlePlacesKey={placesKey} />;

  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
  return key ? <GoogleLocationPicker {...props} apiKey={key} /> : <OpenStreetMapPicker {...props} />;
}
