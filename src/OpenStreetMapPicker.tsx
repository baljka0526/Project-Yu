import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { demoFoods } from "./data/demo";
import { searchRestaurants } from "./lib/repository";
import type { RestaurantSuggestion } from "./lib/repository";
import type { MapLocation } from "./lib/map-location";
import { searchOpenStreetMap } from "./lib/osm-search";
import { GooglePlacesSearch } from "./GooglePlacesSearch";

type Place = RestaurantSuggestion & { latitude: number | null; longitude: number | null };

const defaultPoint: MapLocation = { latitude: 47.9185, longitude: 106.9177 };
const tileUrl = import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export function OpenStreetMapPicker({ initial, initialQuery, onPick, fallbackNotice, googlePlacesKey }: {
  initial: MapLocation | null;
  initialQuery: string;
  onPick: (point: MapLocation, place?: Place) => void;
  fallbackNotice?: string;
  googlePlacesKey?: string;
}) {
  const mapElementRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.CircleMarker | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const [point, setPoint] = useState<MapLocation | null>(initial);
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<Place[]>([]);
  const [chosenPlace, setChosenPlace] = useState<Place | undefined>();
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState("");
  const [locating, setLocating] = useState(false);
  const [googleSearchFailed, setGoogleSearchFailed] = useState(false);
  const [googlePreview, setGooglePreview] = useState<MapLocation | null>(null);
  const useGoogleSearch = googlePlacesKey && !googleSearchFailed;
  const handleGoogleSearchError = useCallback(() => {
    setGooglePreview(null);
    setGoogleSearchFailed(true);
  }, []);

  useEffect(() => {
    const element = mapElementRef.current;
    if (!element) return;
    const start = initial ?? defaultPoint;
    const map = L.map(element, { scrollWheelZoom: false }).setView([start.latitude, start.longitude], initial ? 16 : 13);
    mapRef.current = map;
    L.tileLayer(tileUrl, {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
    }).addTo(map);
    if (initial) pinRef.current = L.circleMarker([initial.latitude, initial.longitude], {
      radius: 11, color: "#fff", weight: 3, fillColor: "#ed6e4a", fillOpacity: 1,
    }).addTo(map);
    map.on("click", ({ latlng }) => {
      const selected = { latitude: latlng.lat, longitude: latlng.lng };
      setGooglePreview(null);
      setPoint(selected);
      setChosenPlace(undefined);
      setMessage("");
      onPick(selected);
      if (pinRef.current) pinRef.current.setLatLng(latlng);
      else pinRef.current = L.circleMarker(latlng, { radius: 11, color: "#fff", weight: 3, fillColor: "#ed6e4a", fillOpacity: 1 }).addTo(map);
    });
    requestAnimationFrame(() => map.invalidateSize());
    return () => { searchAbortRef.current?.abort(); map.remove(); mapRef.current = null; pinRef.current = null; };
  }, []);

  useEffect(() => {
    setPoint(initial);
    if (!initial) { pinRef.current?.remove(); pinRef.current = null; return; }
    if (!mapRef.current) return;
    mapRef.current.setView([initial.latitude, initial.longitude], 16);
    if (pinRef.current) pinRef.current.setLatLng([initial.latitude, initial.longitude]);
    else pinRef.current = L.circleMarker([initial.latitude, initial.longitude], {
      radius: 11, color: "#fff", weight: 3, fillColor: "#ed6e4a", fillOpacity: 1,
    }).addTo(mapRef.current);
  }, [initial?.latitude, initial?.longitude]);

  useEffect(() => { setQuery(initialQuery); }, [initialQuery]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !googlePreview) return;
    const position: L.LatLngTuple = [googlePreview.latitude, googlePreview.longitude];
    map.setView(position, 17);
    const marker = L.circleMarker(position, {
      radius: 11,
      color: "#b73a1f",
      dashArray: "3 3",
      fillOpacity: 0,
      interactive: false,
    }).addTo(map);
    return () => { marker.remove(); };
  }, [googlePreview]);

  function choose(point: MapLocation, place?: Place) {
    setGooglePreview(null);
    setPoint(point);
    setChosenPlace(place);
    setMessage("");
    onPick(point, place);
    mapRef.current?.setView([point.latitude, point.longitude], 17);
    if (pinRef.current) pinRef.current.setLatLng([point.latitude, point.longitude]);
    else if (mapRef.current) pinRef.current = L.circleMarker([point.latitude, point.longitude], {
      radius: 11, color: "#fff", weight: 3, fillColor: "#ed6e4a", fillOpacity: 1,
    }).addTo(mapRef.current);
  }

  async function search() {
    const term = query.trim();
    if (term.length < 2) { setMessage("Хайх газрын нэрийг 2-оос дээш үсгээр бичнэ үү."); return; }
    searchAbortRef.current?.abort();
    const request = new AbortController();
    searchAbortRef.current = request;
    setSearching(true); setMessage(""); setResults([]);
    try {
      const center = mapRef.current?.getCenter();
      const matches = await searchOpenStreetMap(term, center ? { latitude: center.lat, longitude: center.lng } : defaultPoint, request.signal);
      if (request.signal.aborted) return;
      setResults(matches);
      if (!matches.length) setMessage("OpenStreetMap дээр газар олдсонгүй. Зураг дээр цэг дарж сонгоно уу.");
    } catch {
      if (request.signal.aborted) return;
      // The project's own places still work if the public geocoder is unavailable.
      try {
        const matches = await searchRestaurants(term);
        if (request.signal.aborted) return;
        setResults(matches.map(match => ({ ...match, latitude: match.latitude ?? null, longitude: match.longitude ?? null })));
        setMessage(matches.length ? "OpenStreetMap хайлт түр ажиллахгүй байна. Баазад байгаа газруудыг харууллаа." : "Хайлт түр ажиллахгүй байна. Зураг дээр цэг дарж сонгоно уу.");
        return;
      } catch { /* Local demo fallback below. */ }
      const demos = demoFoods.filter(food => food.restaurant.toLocaleLowerCase().startsWith(term.toLocaleLowerCase()))
        .map(food => ({ id: food.restaurantId, name: food.restaurant, address: food.address, city: food.city,
          latitude: food.latitude ?? null, longitude: food.longitude ?? null }));
      setResults([...new Map(demos.map(place => [place.id, place])).values()]);
      setMessage(demos.length ? "OpenStreetMap хайлт түр ажиллахгүй байна. Жишээ газруудыг харууллаа." : "Хайлт түр ажиллахгүй байна. Зураг дээр цэг дарж сонгоно уу.");
    } finally { if (searchAbortRef.current === request) setSearching(false); }
  }

  function locate() {
    if (!navigator.geolocation) { setMessage("Энэ төхөөрөмж байршил тогтоохгүй байна."); return; }
    setLocating(true); setMessage("");
    navigator.geolocation.getCurrentPosition(
      position => { choose({ latitude: position.coords.latitude, longitude: position.coords.longitude }); setLocating(false); },
      () => { setMessage("Байршил авах зөвшөөрөл эсвэл төхөөрөмжийн GPS тохиргоог шалгана уу."); setLocating(false); },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  }

  return <div className="location-picker-inline">
    {fallbackNotice && <p role="status" className="location-picker-notice">{fallbackNotice}</p>}
    {googleSearchFailed && <p role="status" className="location-picker-notice">Google Places ачаалсангүй. OpenStreetMap хайлт ашиглах боломжтой.</p>}
    {useGoogleSearch ? <GooglePlacesSearch apiKey={googlePlacesKey} onPreview={setGooglePreview} onError={handleGoogleSearchError} /> : <>
    <div className="location-picker-search"><input aria-label="Хоолны газар хайх" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void search(); } }} placeholder="Газрын нэрээр хайх" /><button type="button" disabled={searching} onClick={() => { void search(); }}>{searching ? "Хайж байна…" : "Хайх"}</button></div>
    {results.length > 0 && <ul className="location-picker-results" aria-label="Олдсон газрууд">{results.map(place => <li key={place.id}><button type="button" disabled={place.latitude == null || place.longitude == null} onClick={() => { if (place.latitude != null && place.longitude != null) choose({ latitude: place.latitude, longitude: place.longitude }, place); }}><strong>{place.name}</strong><span>{place.address || place.city}{place.latitude == null || place.longitude == null ? " · Газрын зурагт цэггүй" : ""}</span></button></li>)}</ul>}
    </>}
    <div className="location-picker-map-wrap"><div className="location-picker-map" ref={mapElementRef} aria-label="Байршил сонгох газрын зураг" /><button className="location-picker-locate" type="button" disabled={locating} onClick={locate}>{locating ? "Тогтоож байна…" : "◎ Миний байршил"}</button></div>
    {(message || !googlePreview) && <p className="location-picker-status" role="status">{message || (point ? `${chosenPlace?.name ? `${chosenPlace.name} · ` : ""}${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}` : "Газрын зураг дээр цэг дарж сонгоно уу.")}</p>}
  </div>;
}
