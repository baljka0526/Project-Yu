import {useEffect, useRef, useState} from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import locateIcon from "../Illustration and icons/Locate.svg";
import type {MapLocation} from "./lib/map-location";

import pin from "./assets/review-pin.svg";

export default function NewPlace({point,onPoint}:{
  point:MapLocation|null;
  onPoint:(point:MapLocation)=>void;
}) {
  const surface=useRef<HTMLDivElement>(null);
  const map=useRef<L.Map|null>(null);
  const initialPoint = useRef(point).current;
  const [error,setError]=useState("");
  const [locating,setLocating]=useState(false);
  useEffect(()=>{
    const view=L.map(surface.current!,{zoomControl:false,scrollWheelZoom:false}).setView(initialPoint ? [initialPoint.latitude,initialPoint.longitude] : [47.9185,106.9177],initialPoint ? 17 : 14);
    map.current=view;
    L.tileLayer(import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(view);
    let selecting = false;
    function selectCenter() {
      const center=view.getCenter();
      onPoint({latitude:center.lat,longitude:center.lng});
      setError("");
    }
    view.on("click",({latlng})=>{
      view.panTo(latlng,{animate:false});
      selectCenter();
    });
    // Leaflet also emits moveend on zoom and resize. Only commit intentional pans.
    view.on("dragstart",()=>{ selecting = true; });
    view.on("keydown",event=>{
      if (event.originalEvent.key.startsWith("Arrow")) selecting = true;
    });
    view.on("moveend",()=>{
      if (selecting) selectCenter();
      selecting = false;
    });
    const resize=new ResizeObserver(()=>view.invalidateSize());
    resize.observe(surface.current!);
    return ()=>{resize.disconnect();map.current=null;view.remove()};
  },[initialPoint,onPoint]);
  function locate(){
    if(!navigator.geolocation){setError("Байршил тогтоох боломжгүй.");return}
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({coords})=>{
      setLocating(false);
      map.current?.setView([coords.latitude,coords.longitude],17,{animate:false});
      onPoint({latitude:coords.latitude,longitude:coords.longitude});
      setError("");
    },()=>{setLocating(false);setError("Байршлаа тогтоож чадсангүй. Зураг дээр газраа сонгоно уу.")},{timeout:10000});
  }
  return <div className="review-map">Газрын зураг дээр сонгоно уу
        <p className="review-hint" role="status">{point ? "Байршил сонгогдлоо. Өөрчлөх бол газрын зургийг чирнэ үү." : "Газраа товших эсвэл зургийг чирж тэмдэглэгээг тааруулна уу."}</p>
        <div className="place-map">
          <div ref={surface} aria-label="Байршил сонгох газрын зураг"/>
          <img className="review-pin" src={pin} alt=""/>
          <button type="button" aria-label="Миний байршил" disabled={locating} onClick={locate}>{locating?"…":<img src={locateIcon} alt=""/>}</button>
          <button type="button" aria-label="Холдуулах" onClick={()=>map.current?.zoomOut()}>−</button>
          <button type="button" aria-label="Ойртуулах" onClick={()=>map.current?.zoomIn()}>+</button>
        </div>
      {error && <span className="field-error" role="alert">{error}</span>}
    </div>;
}
