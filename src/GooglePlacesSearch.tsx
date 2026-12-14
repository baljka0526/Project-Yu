import { Loader } from "./Loader";
import { useEffect, useRef, useState } from "react";
import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import type { MapLocation } from "./lib/map-location";

type Props = {
  apiKey: string;
  onPreview: (point: MapLocation | null) => void;
  onError: () => void;
};

export function GooglePlacesSearch({ apiKey, onPreview, onError }: Props) {
  const inputRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const inputHost = inputRef.current;
    const detailsHost = detailsRef.current;
    if (!inputHost || !detailsHost) return;

    const controller = new AbortController();
    const { signal } = controller;
    setOptions({ key: apiKey, v: "weekly", language: "mn" });
    void importLibrary("places").then(places => {
      if (signal.aborted) return;

      const autocomplete = new places.BasicPlaceAutocompleteElement({
        includedRegionCodes: ["mn"],
        placeholder: "Газрын нэрээр хайх",
      });
      autocomplete.setAttribute("aria-label", "Google Places дээр газар хайх");
      autocomplete.addEventListener("gmp-error", onError, { signal });
      autocomplete.addEventListener("gmp-select", ({ place }) => {
        onPreview(null);
        const details = new places.PlaceDetailsCompactElement();
        details.setAttribute("orientation", "horizontal");
        const request = new places.PlaceDetailsPlaceRequestElement();
        request.place = place.id;
        details.append(request, new places.PlaceNameElement(), new places.PlaceAddressElement(), new places.PlaceAttributionElement());
        details.addEventListener("gmp-load", () => {
          if (details.parentElement !== detailsHost) return;
          const location = details.place?.location;
          if (location) onPreview({ latitude: location.lat(), longitude: location.lng() });
          setMessage(location ? "" : "Энэ газрын байршил олдсонгүй.");
        }, { signal });
        details.addEventListener("gmp-error", () => {
          if (details.parentElement !== detailsHost) return;
          details.remove();
          setMessage("Сонгосон газрын мэдээллийг ачаалж чадсангүй.");
        }, { signal });
        detailsHost.replaceChildren(details);
        setMessage(null);
      }, { signal });
      inputHost.replaceChildren(autocomplete);
      setMessage("");
    }).catch(() => { if (!signal.aborted) onError(); });

    return () => {
      controller.abort();
      inputHost.replaceChildren();
      detailsHost.replaceChildren();
    };
  }, [apiKey, onPreview, onError]);

  return <div className="location-picker-google-search">
    <div ref={inputRef} onKeyDown={event => {
      if (event.key === "Enter") event.preventDefault();
    }} />
    <div ref={detailsRef} />
    {message === null ? <Loader small label="Газрын мэдээлэл ачаалж байна…" /> : message && <p className="location-picker-status" role="status">{message}</p>}
  </div>;
}
