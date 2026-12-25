import {useEffect, useRef, useState} from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import locateIcon from "../Illustration and icons/Locate.svg";
import type {MapLocation} from "./lib/map-location";

export default function NewPlace({initialName,close,select,draftPlace}:{
  draftPlace?:{address:string;point:MapLocation|null};
  initialName:string;
  close:()=>void;
  select:(name:string,address:string,point:MapLocation)=>void;
}) {
  const box=useRef<HTMLDialogElement>(null);
  const surface=useRef<HTMLDivElement>(null);
  const map=useRef<L.Map|null>(null);
  const [name,setName]=useState(initialName);
  const [address,setAddress]=useState(draftPlace?.address ?? "");
  const [point,setPoint]=useState<MapLocation|null>(draftPlace?.point ?? null);
  const [error,setError]=useState("");
  const [locating,setLocating]=useState(false);
  useEffect(()=>{
    const dialog=box.current!;
    dialog.showModal();
    const view=L.map(surface.current!,{zoomControl:false,scrollWheelZoom:false}).setView(point ? [point.latitude,point.longitude] : [47.9185,106.9177],point ? 17 : 14);
    map.current=view;
    L.tileLayer(import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(view);
    view.on("click",({latlng})=>view.panTo(latlng,{animate:false}));
    view.on("moveend",()=>{
      const center=view.getCenter();
      setPoint({latitude:center.lat,longitude:center.lng});
      setError("");
    });
    const resize=new ResizeObserver(()=>view.invalidateSize());
    resize.observe(surface.current!);
    return ()=>{resize.disconnect();map.current=null;view.remove();dialog.close()};
  },[]);
  function locate(){
    if(!navigator.geolocation){setError("Байршил тогтоох боломжгүй.");return}
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({coords})=>{
      setLocating(false);
      map.current?.setView([coords.latitude,coords.longitude],17);
    },()=>{setLocating(false);setError("Байршлаа тогтоож чадсангүй. Зураг дээр газраа сонгоно уу.")},{timeout:10000});
  }
  return <dialog ref={box} className="new-place" aria-label={draftPlace ? "Газрын мэдээлэл засах" : "Шинэ газар"} onCancel={close} onClick={e=>{if(e.target===box.current)close()}}>
    <form onSubmit={e=>{
      e.preventDefault();
      // Portal events also bubble to the review form in the React tree.
      e.stopPropagation();
      if(name.trim().length<2) return setError("Газрын нэрээ оруулна уу.");
      if(!point) return setError("Газрын зураг дээр байршлаа сонгоно уу.");
      if(!address.trim())return setError("Хаягаа оруулна уу.");
      select(name.trim(),address.trim(),point);
    }}>
      <label>Хоолны газрын нэр<input value={name} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={120}/></label>
      <div>Байршил
        <div className="place-map">
          <div ref={surface} aria-label="Байршил сонгох газрын зураг"/>
          <span className="place-pin"/>
          <button type="button" aria-label="Миний байршил" disabled={locating} onClick={locate}>{locating?"…":<img src={locateIcon} alt=""/>}</button>
          <button type="button" aria-label="Холдуулах" onClick={()=>map.current?.zoomOut()}>−</button>
          <button type="button" aria-label="Ойртуулах" onClick={()=>map.current?.zoomIn()}>+</button>
        </div>
      </div>
      <label>Хаягийн тайлбар<input value={address} onChange={e=>setAddress(e.target.value)} placeholder="Хэн ч уншсан ойлгомжтой байдлаар бичээрэй." required maxLength={240}/></label>
      {error && <span className="field-error" role="alert">{error}</span>}
      <button className="primary-button">{draftPlace ? "Хадгалах" : "Сонгох"}</button>
      <button type="button" className="secondary-button" onClick={close}>Болих</button>
    </form>
  </dialog>
}
