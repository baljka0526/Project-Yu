import { useEffect, useRef, useState } from "react";
import logo from "../Logo_Transparent.svg";
import linkIcon from "../Link.svg";
import instagramIcon from "../Instagram.svg";
import facebookIcon from "../Facebook.svg";
import messengerIcon from "../Messenger.svg";
import locationIcon from "../location_on.svg";
import upvoteIcon from "./assets/vote-up.svg";
import type { Food } from "./types";
import { makeShareCard } from "./lib/share-card";
import { recordFoodShare } from "./lib/repository";

type Channel = "story" | "post" | "messenger" | "copy";

function downloadImage(file: File) {
  const objectUrl = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
}

export function ShareDialog({ food, onClose, onCount }: { food: Food; onClose: () => void; onCount: (count: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const events = useRef(new Map<Channel, string>());
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageError, setImageError] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<Channel | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState("");
  const url = `${window.location.origin}/food/${encodeURIComponent(food.id)}`;
  const title = `${food.restaurant.replace(" · Жишээ мэдээлэл", "")} — ${food.name}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`${window.location.origin}/share/${encodeURIComponent(food.id)}`)}`;

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    dialog.current?.showModal();
    document.body.style.overflow = "hidden";
    const node = dialog.current;
    return () => { node?.close(); document.body.style.overflow = previousOverflow; previousFocus?.focus(); };
  }, []);
  useEffect(() => {
    let active = true;
    makeShareCard(food).then(file => { if (active) setImageFile(file); })
      .catch(() => { if (active) setImageError(true); });
    return () => { active = false; };
  }, [food]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 3200);
    return () => window.clearTimeout(timer);
  }, [message]);

  const track = async (channel: Channel, recordedAs: "copy" | "facebook" | "native") => {
    if (!events.current.has(channel)) events.current.set(channel, crypto.randomUUID());
    try {
      const count = await recordFoodShare(food.id, events.current.get(channel)!, recordedAs);
      if (count !== null) onCount(count);
    } catch { /* Sharing remains available if analytics is unavailable. */ }
  };

  const shareImage = async (channel: "story" | "messenger") => {
    if (busy) return;
    if (!imageFile) { setMessage("Зураг бэлдэж байна…"); return; }
    setBusy(channel); setFallbackUrl(""); setMessage("");
    try {
      const file = imageFile;
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        try {
          await navigator.share({ files: [file], title, text: url });
          setMessage("Зургийг share цэс рүү дамжууллаа. Тэндээс хүссэн апп-аа сонгоно уу.");
          void track(channel, "native");
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") { setMessage(""); return; }
        }
      }
      if (channel === "messenger") {
        await navigator.clipboard.writeText(url);
        setMessage("Холбоос хууллаа. Messenger-т оруулахдаа буулгана уу.");
        setFallbackUrl("https://www.messenger.com/");
        void track(channel, "copy");
      } else {
        downloadImage(file);
        setMessage("Зураг татагдлаа. Instagram Story-д зургаа сонгож оруулна уу.");
        setFallbackUrl("https://www.instagram.com/");
      }
    } catch {
      setMessage("Зураг үүсгэж чадсангүй. Зургийг татаж авахыг дахин оролдоно уу.");
    } finally { setBusy(null); }
  };

  return <dialog ref={dialog} className="share-dialog" aria-labelledby="share-dialog-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="share-dialog-content">
      <div className="share-dialog-heading"><h2 id="share-dialog-title">Хуваалцах</h2><button autoFocus className="icon-button" type="button" aria-label="Хуваалцах цонхыг хаах" onClick={onClose}>×</button></div>
      <div className="share-card-preview" role="img" aria-label={`${title} хоолны хуваалцах карт`}>
        <div className={`share-card-photo ${food.photo ? "" : "share-card-photo-empty"}`} style={food.photo ? { backgroundImage: `linear-gradient(0deg, #1b2732e8, transparent 55%), url(${JSON.stringify(food.photo)})` } : undefined}>
          <span>“{food.quote.trim() || food.originalReview?.body || ""}”</span>
        </div>
        <div className="share-card-body"><strong>{title}</strong><div className="share-card-address"><img src={locationIcon} alt="" />{food.address && food.address !== "Хаяг баталгаажаагүй" ? food.address : food.city}</div><div className="share-card-bottom"><span className="share-card-votes"><img src={upvoteIcon} alt="" />{food.upvotes ?? 0}</span><img src={logo} alt="TasteChek" /></div></div>
      </div>
      <div className="share-platforms" aria-label="Хуваалцах сонголтууд">
        <button type="button" disabled={Boolean(busy)} onClick={async () => { setBusy("copy"); try { await navigator.clipboard.writeText(url); setMessage("Холбоос хууллаа."); setFallbackUrl(""); void track("copy", "copy"); } catch { setMessage("Холбоос хуулж чадсангүй."); } finally { setBusy(null); } }}><span className="share-platform-mark link-mark" aria-hidden="true"><img src={linkIcon} alt="" /></span><span>Линк<br />хуулах</span></button>
        <button type="button" disabled={Boolean(busy) || !imageFile} onClick={() => void shareImage("story")}><span className="share-platform-mark instagram-mark" aria-hidden="true"><img src={instagramIcon} alt="" /></span><span>Story</span></button>
        <button type="button" disabled={Boolean(busy)} onClick={() => { window.open(facebookUrl, "_blank", "noopener,noreferrer"); void track("post", "facebook"); }}><span className="share-platform-mark facebook-mark" aria-hidden="true"><img src={facebookIcon} alt="" /></span><span>Post</span></button>
        <button type="button" disabled={Boolean(busy) || !imageFile} onClick={() => void shareImage("messenger")}><span className="share-platform-mark messenger-mark" aria-hidden="true"><img src={messengerIcon} alt="" /></span><span>Messenger</span></button>
      </div>
      {message && <div className="toast share-toast" role="status">{message}</div>}
      {!imageFile && <p className="share-preparing" role={imageError ? "alert" : "status"}>{imageError ? "Зураг үүсгэж чадсангүй. Хуудсаа дахин нээнэ үү." : "Зураг бэлдэж байна…"}</p>}
      {fallbackUrl && <a className="share-fallback-link" href={fallbackUrl} target="_blank" rel="noopener noreferrer" onClick={() => { if (fallbackUrl === facebookUrl) void track("post", "facebook"); }}>Нээх ↗</a>}
    </div>
  </dialog>;
}
