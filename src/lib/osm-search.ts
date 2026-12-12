import type { MapLocation } from "./map-location";

export type OpenStreetMapPlace = MapLocation & {
  id: string;
  name: string;
  address: string;
  city: string;
};

type PhotonFeature = {
  geometry?: { coordinates?: unknown };
  properties?: Record<string, unknown>;
};

const endpoint = import.meta.env.VITE_PHOTON_SEARCH_URL || "https://photon.komoot.io/api/";
const cache = new Map<string, { expiresAt: number; places: OpenStreetMapPlace[] }>();

function string(value: unknown): string { return typeof value === "string" ? value.trim() : ""; }

export function parsePhotonPlaces(value: unknown): OpenStreetMapPlace[] {
  if (!value || typeof value !== "object" || !Array.isArray((value as { features?: unknown }).features)) return [];
  return ((value as { features: PhotonFeature[] }).features).flatMap(feature => {
    const coordinates = feature?.geometry?.coordinates;
    const props = feature?.properties;
    if (!Array.isArray(coordinates) || !props) return [];
    if (string(props.countrycode).toUpperCase() !== "MN") return [];
    if (typeof coordinates[0] !== "number" || typeof coordinates[1] !== "number") return [];
    const longitude = coordinates[0];
    const latitude = coordinates[1];
    const name = string(props.name);
    if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return [];
    const street = [string(props.housenumber), string(props.street)].filter(Boolean).join(" ");
    const city = string(props.city) || string(props.county) || string(props.state);
    const address = [street, string(props.district), city].filter(Boolean).join(", ");
    return [{ id: `osm:${string(props.osm_type)}:${String(props.osm_id ?? `${latitude},${longitude}`)}`, name, address, city, latitude, longitude }];
  });
}

export async function searchOpenStreetMap(query: string, near: MapLocation, signal?: AbortSignal): Promise<OpenStreetMapPlace[]> {
  const term = query.trim();
  if (term.length < 2) return [];
  const cacheKey = `${term.toLocaleLowerCase()}|${near.latitude.toFixed(2)},${near.longitude.toFixed(2)}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.places;
  const url = new URL(endpoint);
  url.searchParams.set("q", term);
  url.searchParams.set("countrycode", "MN");
  url.searchParams.set("limit", "6");
  url.searchParams.set("lat", String(near.latitude));
  url.searchParams.set("lon", String(near.longitude));
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Photon search failed (${response.status})`);
  const places = parsePhotonPlaces(await response.json());
  cache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, places });
  return places;
}
