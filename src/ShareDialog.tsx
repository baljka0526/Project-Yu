import { useEffect, useRef, useState } from "react";
import type { Food } from "./types";
import { recordFoodShare } from "./lib/repository";

type Channel = "facebook" | "whatsapp" | "x" | "telegram" | "copy";

export function ShareDialog({ food, onClose, onCount }: { food: Food; onClose: () => void; onCount: (count: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const events = useRef(new Map<Channel, string>());
  const [message, setMessage] = useState("");
  const [copying, setCopying] = useState(false);
  const url = `${window.location.origin}/food/${encodeURIComponent(food.id)}`;
  const title = `${food.restaurant} — ${food.name}`;
  const platforms: { id: Exclude<Channel, "copy">; name: string; mark: string; href: string }[] = [
    { id: "facebook", name: "Facebook", mark: "f", href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
    { id: "whatsapp", name: "WhatsApp", mark: "◔", href: `https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}` },
    { id: "x", name: "X", mark: "𝕏", href: `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}` },
    { id: "telegram", name: "Telegram", mark: "➤", href: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}` },
  ];
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    dialog.current?.showModal();
    document.body.style.overflow = "hidden";
    const node = dialog.current;
    return () => { node?.close(); document.body.style.overflow = previousOverflow; previousFocus?.focus(); };
  }, []);
  const track = async (channel: Channel) => {
    if (!events.current.has(channel)) events.current.set(channel, crypto.randomUUID());
    try {
      const count = await recordFoodShare(food.id, events.current.get(channel)!, channel);
      if (count !== null) onCount(count);
      return count !== null;
    } catch { return false; }
  };
  return <dialog ref={dialog} className="share-dialog" aria-labelledby="share-dialog-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="share-dialog-content">
      <div className="share-dialog-heading"><h2 id="share-dialog-title">Хуваалцах</h2><button autoFocus className="icon-button" type="button" aria-label="Хуваалцах цонхыг хаах" onClick={onClose}>×</button></div>
      <p className="share-food-title">{title}</p>
      <div className="share-platforms">{platforms.map(platform => <a key={platform.id} href={platform.href} target="_blank" rel="noopener noreferrer" onClick={() => {
        setMessage(`${platform.name}-д хуваалцах цонх нээгдэнэ.`);
        void track(platform.id).then(saved => { if (!saved) setMessage(`${platform.name}-д хуваалцах холбоос нээгдсэн. Үйлдлийн тоог бүртгэсэнгүй.`); });
      }} aria-label={`${platform.name}-д хуваалцах (шинэ цонх)`}><span className={`share-platform-mark ${platform.id}`} aria-hidden="true">{platform.id === "whatsapp" ? <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-12 7l-4 1 1-4a8 8 0 1 1 15-4Z" /><path d="M8 7.5c0 4 3.5 7.5 7.5 7.5l1-2.2-2.5-1.2-1 1c-1.4-.7-2.4-1.7-3-3l1-1L9.8 6.5 8 7.5Z" /></svg> : platform.mark}</span><span>{platform.name}</span></a>)}</div>
      <div className="share-copy-row"><input aria-label="Хуваалцах холбоос" readOnly value={url} onFocus={event => event.currentTarget.select()} /><button className="primary-button" type="button" disabled={copying} onClick={async () => {
        setCopying(true);
        try {
          await navigator.clipboard.writeText(url);
          setMessage("Холбоос хууллаа.");
          const saved = await track("copy");
          if (!saved) setMessage("Холбоос хууллаа. Үйлдлийн тоог бүртгэсэнгүй.");
        } catch { setMessage("Автоматаар хуулж чадсангүй. Холбоосыг сонгоод гараар хуулна уу."); }
        finally { setCopying(false); }
      }}>{copying ? "Хуулж байна…" : "Хуулах"}</button></div>
      <p className="share-count-note">Тоо нь холбоос хуулсан болон сошиал руу хуваалцах үйлдлийг илэрхийлнэ. Нийтлэл нийтлэгдсэнийг батлахгүй.</p>
      <p className="share-status" role="status">{message}</p>
    </div>
  </dialog>;
}
