import { useEffect, useRef, useState } from "react";
import linkIcon from "../Link.svg";
import type { Food } from "./types";
import { makeShareCard } from "./lib/share-card";
import { recordFoodShare } from "./lib/repository";

export function foodShareUrl(id: string) {
  return new URL("/share/" + encodeURIComponent(id), window.location.origin).href;
}

export function ShareDialog({ food, onClose, onCount }: { food: Food; onClose: () => void; onCount: (count: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const eventId = useRef<string | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const title = `${food.restaurant.replace(" · Жишээ мэдээлэл", "")} — ${food.name}`;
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
    let previewUrl: string | undefined;
    setCard(null);
    setImageError(false);
    makeShareCard(food).then(file => {
      if (!active) return;
      previewUrl = URL.createObjectURL(file);
      setCard(previewUrl);
    }).catch(() => { if (active) setImageError(true); });
    return () => {
      active = false;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [food]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 3200);
    return () => window.clearTimeout(timer);
  }, [message]);

  async function copyLink() {
    setBusy(true);
    try {
      await navigator.clipboard.writeText(foodShareUrl(food.id));
      setMessage("Холбоос хууллаа.");
    } catch {
      setMessage("Холбоос хуулж чадсангүй.");
      return;
    } finally { setBusy(false); }
    try {
      eventId.current ??= crypto.randomUUID();
      const count = await recordFoodShare(food.id, eventId.current, "copy");
      if (count !== null) onCount(count);
    } catch { /* Copying works even if analytics is unavailable. */ }
  }

  return <dialog ref={dialog} className="share-dialog" aria-labelledby="share-dialog-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="share-dialog-content">
      <div className="share-dialog-heading"><h2 id="share-dialog-title">Хуваалцах</h2><button autoFocus className="icon-button" type="button" aria-label="Хуваалцах цонхыг хаах" onClick={onClose}>×</button></div>
      {card
        ? <img className="share-card-preview" src={card} width={1080} height={1620} alt={`${title} хоолны хуваалцах карт`} />
        : !imageError && <div className="share-card-preview share-card-placeholder" aria-hidden="true" />}
      <button className="share-copy" type="button" disabled={busy} onClick={copyLink}>
        <img src={linkIcon} alt="" />Линк хуулах
      </button>
      {message && <div className="toast share-toast" role="status">{message}</div>}
      {!card && <p className="share-preparing" role={imageError ? "alert" : "status"}>{imageError ? "Зураг үүсгэж чадсангүй. Хуудсаа дахин нээнэ үү." : "Зураг бэлдэж байна…"}</p>}
    </div>
  </dialog>;
}
