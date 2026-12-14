import { Loader } from "./Loader";
import { useEffect, useRef, useState } from "react";
import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import type { LocationPickerProps, PickerPlace } from "./LocationPicker";
import type { MapLocation } from "./lib/map-location";
import { OpenStreetMapPicker } from "./OpenStreetMapPicker";

const defaultPoint: MapLocation = { latitude: 47.9185, longitude: 106.9177 };

export function GoogleLocationPicker({ apiKey, ...props }: LocationPickerProps & { apiKey: string }) {
  const [libraries, setLibraries] = useState<{ maps: google.maps.MapsLibrary; places: google.maps.PlacesLibrary } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setOptions({ key: apiKey, v: "weekly", language: "mn" });
    Promise.all([importLibrary("maps"), importLibrary("places")]).then(([maps, places]) => {
      if (active) setLibraries({ maps, places });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [apiKey]);
  if (failed) return <OpenStreetMapPicker {...props} fallbackNotice="Google Maps ачаалагдсангүй. Нөөц газрын зураг нээлээ." />;
  if (!libraries) return <Loader label="Google Maps ачаалж байна…" />;
  return <GooglePickerMap {...props} libraries={libraries} onMapError={() => setFailed(true)} />;
}

function GooglePickerMap({ initial, initialQuery, onPick, libraries, onMapError }: LocationPickerProps & {
  libraries: { maps: google.maps.MapsLibrary; places: google.maps.PlacesLibrary };
  onMapError: () => void;
}) {
  const mapElementRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const tokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const requestId = useRef(0);
  const skipNextSearch = useRef(false);
  const [point, setPoint] = useState<MapLocation | null>(initial);
  const [query, setQuery] = useState(initialQuery);
  const [predictions, setPredictions] = useState<google.maps.places.PlacePrediction[]>([]);
  const [chosenPlace, setChosenPlace] = useState<PickerPlace | undefined>();
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const element = mapElementRef.current;
    if (!element) return;
    try {
      const start = initial ?? defaultPoint;
      const map = new libraries.maps.Map(element, {
        center: { lat: start.latitude, lng: start.longitude }, zoom: initial ? 16 : 13,
        mapTypeControl: false, streetViewControl: false, fullscreenControl: false,
        gestureHandling: "cooperative",
      });
      mapRef.current = map;
      if (initial) markerRef.current = new google.maps.Marker({ map, position: { lat: initial.latitude, lng: initial.longitude } });
      const click = map.addListener("click", (event: google.maps.MapMouseEvent) => {
        if (!event.latLng) return;
        const selected = { latitude: event.latLng.lat(), longitude: event.latLng.lng() };
        setPoint(selected); setChosenPlace(undefined); setMessage(""); onPick(selected);
        if (markerRef.current) markerRef.current.setPosition(event.latLng);
        else markerRef.current = new google.maps.Marker({ map, position: event.latLng });
      });
      return () => { click.remove(); markerRef.current?.setMap(null); mapRef.current = null; };
    } catch { onMapError(); }
  }, []);

  useEffect(() => {
    setPoint(initial);
    if (!initial) { markerRef.current?.setMap(null); markerRef.current = null; return; }
    if (!mapRef.current) return;
    const position = { lat: initial.latitude, lng: initial.longitude };
    mapRef.current.panTo(position);
    mapRef.current.setZoom(16);
    if (markerRef.current) markerRef.current.setPosition(position);
    else markerRef.current = new google.maps.Marker({ map: mapRef.current, position });
  }, [initial?.latitude, initial?.longitude]);

  useEffect(() => { setQuery(initialQuery); }, [initialQuery]);

  function choose(selected: MapLocation, place?: PickerPlace) {
    setPoint(selected); setChosenPlace(place); setMessage("");
    onPick(selected, place);
    const position = { lat: selected.latitude, lng: selected.longitude };
    mapRef.current?.panTo(position);
    mapRef.current?.setZoom(17);
    if (markerRef.current) markerRef.current.setPosition(position);
    else if (mapRef.current) markerRef.current = new google.maps.Marker({ map: mapRef.current, position });
  }

  async function search(term: string) {
    const input = term.trim();
    const currentRequest = ++requestId.current;
    if (input.length < 2) { setPredictions([]); setMessage(input ? "Хайх газрын нэрийг 2-оос дээш үсгээр бичнэ үү." : ""); return; }
    setSearching(true); setMessage("");
    try {
      tokenRef.current ??= new libraries.places.AutocompleteSessionToken();
      const { suggestions } = await libraries.places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        includedRegionCodes: ["mn"],
        input, sessionToken: tokenRef.current, locationBias: mapRef.current?.getBounds() ?? undefined,
      });
      if (currentRequest !== requestId.current) return;
      const next = suggestions.flatMap(suggestion => suggestion.placePrediction ? [suggestion.placePrediction] : []);
      setPredictions(next);
      if (!next.length) setMessage("Газар олдсонгүй. Газрын зураг дээр цэг дарж сонгож болно.");
    } catch {
      if (currentRequest === requestId.current) { setPredictions([]); setMessage("Google Places хайлт ажилласангүй. API түлхүүр болон Places API (New)-ийг шалгана уу."); }
    } finally { if (currentRequest === requestId.current) setSearching(false); }
  }

  useEffect(() => {
    if (skipNextSearch.current) { skipNextSearch.current = false; return; }
    if (query.trim().length < 2) { setPredictions([]); return; }
    const timer = window.setTimeout(() => { void search(query); }, 350);
    return () => { window.clearTimeout(timer); ++requestId.current; };
  }, [query]);

  async function selectPrediction(prediction: google.maps.places.PlacePrediction) {
    setSearching(true); setMessage("");
    try {
      const place = prediction.toPlace();
      await place.fetchFields({ fields: ["displayName", "formattedAddress", "location"] });
      if (!place.location) throw new Error("Missing place location");
      const selected = { latitude: place.location.lat(), longitude: place.location.lng() };
      choose(selected, { id: place.id || prediction.placeId, name: place.displayName || prediction.text.toString(), address: place.formattedAddress || "", city: "", ...selected });
      skipNextSearch.current = true;
      setQuery(place.displayName || prediction.text.toString());
      setPredictions([]);
      tokenRef.current = null;
    } catch { setMessage("Энэ газрын координатыг авч чадсангүй. Зураг дээр цэг дарж сонгоно уу."); }
    finally { setSearching(false); }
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
    <div className="location-picker-search"><input aria-label="Google Places дээр газар хайх" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void search(query); } }} placeholder="Газрын нэр эсвэл хаяг" autoComplete="off" /><button type="button" disabled={searching} onClick={() => { void search(query); }}>{searching ? "Хайж байна…" : "Хайх"}</button></div>
    {predictions.length > 0 && <ul className="location-picker-results" aria-label="Google Places үр дүн">{predictions.map(prediction => <li key={prediction.placeId}><button type="button" onClick={() => { void selectPrediction(prediction); }}>{prediction.text.toString()}</button></li>)}</ul>}
    <div className="location-picker-map-wrap"><div className="location-picker-map" ref={mapElementRef} aria-label="Google газрын зураг" /><button className="location-picker-locate" type="button" disabled={locating} onClick={locate}>{locating ? "Тогтоож байна…" : "◎ Миний байршил"}</button></div>
    {(message || point) && <p className="location-picker-status" role="status">{message || (point && `${chosenPlace?.name ? `${chosenPlace.name} · ` : ""}${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`)}</p>}
  </div>;
}
