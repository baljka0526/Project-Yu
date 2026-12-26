import { useState, useEffect, useId, useRef, type ReactNode } from "react";
import { searchTagSuggestions, type TagSuggestion } from "./lib/repository";

const tagEmojis = ["😊", "😍", "😏", "🔥", "👍", "😐", "🤔", "👎", "😣", "🤢"];

export function usePrefixMatches<T>(value: string, active: boolean, search: (prefix: string) => Promise<T[]>) {
  const [result, setResult] = useState<{ prefix: string; items: T[]; error: boolean }>({ prefix: "", items: [], error: false });
  useEffect(() => {
    const prefix = value.trim();
    if (!active || !prefix) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      search(prefix).then(items => { if (!cancelled) setResult({ prefix, items, error: false }); })
        .catch(() => { if (!cancelled) setResult({ prefix, items: [], error: true }); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [value, active, search]);
  return result.prefix === value.trim() ? result : { prefix: "", items: [] as T[], error: false };
}

function TagNameField({ value, onChange, onEmojiChange }: { value: string; onChange: (value: string) => void; onEmojiChange: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listId = useId();
  const inputId = useId();
  const result = usePrefixMatches<TagSuggestion>(value, open, searchTagSuggestions);
  const visible = open && !!value.trim() && (result.items.length > 0 || result.error);
  const select = (item: TagSuggestion) => { onChange(item.name); onEmojiChange(item.emoji); setOpen(false); setActiveIndex(-1); };
  return <div className="suggestion-field tag-name-field"><label htmlFor={inputId}>Шошгийн нэр</label>
    <input id={inputId} maxLength={32} value={value} onChange={event => { onChange(event.target.value); setOpen(true); setActiveIndex(-1); }} onFocus={() => setOpen(true)} onBlur={event => { if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={event => {
      if (event.key === "Escape" && visible) { event.preventDefault(); setOpen(false); setActiveIndex(-1); }
      if (visible && result.items.length && event.key === "ArrowDown") { event.preventDefault(); setActiveIndex(index => (index + 1) % result.items.length); }
      if (visible && result.items.length && event.key === "ArrowUp") { event.preventDefault(); setActiveIndex(index => (index <= 0 ? result.items.length : index) - 1); }
      if (event.key === "Enter" && visible && activeIndex >= 0) { event.preventDefault(); select(result.items[activeIndex]); }
    }} placeholder="Жишээ нь: Дахиад идмээр" required role="combobox" aria-autocomplete="list" aria-expanded={visible} aria-controls={visible ? listId : undefined} aria-activedescendant={visible && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined} />
    {visible && <div className="prefix-suggestions" id={listId} role="listbox" aria-label="Одоо байгаа шошгууд">
      {result.error ? <p role="status">Санал ачаалсангүй. Шошгоо бичиж болно.</p> : result.items.map((item, index) => <button key={item.name} id={`${listId}-${index}`} role="option" aria-selected={activeIndex === index} type="button" onMouseDown={event => event.preventDefault()} onClick={() => select(item)}><strong>{item.emoji} {item.name}</strong><span>{item.uses} хоолонд хэрэглэсэн</span></button>)}
    </div>}
  </div>;
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  useEffect(()=>{
    const escape=(event: KeyboardEvent)=>{if(event.key==="Escape"&&!event.defaultPrevented) onClose()};
    document.addEventListener("keydown",escape);
    return ()=>document.removeEventListener("keydown",escape);
  },[onClose]);
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-sheet" role="dialog" aria-modal="true" aria-label={title}><div className="modal-handle" /><div className="modal-title-row"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Хаах">×</button></div>{children}</section></div>; }

export function NewTagButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="new-tag-button" onClick={onClick}>
      <span className="new-tag-icon" aria-hidden="true">+</span>
      Шинэ шошго
    </button>
  );
}


export function TagForm({ onAdd, close, saving = false }: {
  onAdd: (name:string, emoji:string) => void; close: () => void; saving?: boolean;
}) {
  const [tagName, setTagName] = useState("");
  const [tagEmoji, setTagEmoji] = useState("😊");
  const dialog = useRef<HTMLDialogElement>(null);
  const tooShort = [...tagName.trim()].length < 2;
  useEffect(() => {
    const sheet = dialog.current!;
    sheet.showModal();
    return () => sheet.close();
  }, []);
  return <dialog ref={dialog} className="modal-sheet tag-dialog" aria-label="Шинэ шошго"
    onCancel={close} onClick={event=>{
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
    }}>
    <form className="tag-modal-form" onSubmit={event => {
      event.preventDefault();
      if(!tooShort && !saving) onAdd(tagName.trim(), tagEmoji);
    }}>
      <TagNameField value={tagName} onChange={setTagName} onEmojiChange={setTagEmoji} />
      {tagName && tooShort && <span className="field-error" role="status">Шошгийн нэр 2-оос доошгүй тэмдэгттэй байна.</span>}
      <div className="emoji-picker">
        <span>Тохирох эможи</span><p>Тохирох эможиг сонгож шошгоо нэмээрэй</p>
        <div>{[...new Set([...tagEmojis, tagEmoji])].map(emoji =>
          <button type="button" className={tagEmoji === emoji ? "selected" : ""} aria-pressed={tagEmoji === emoji}
            key={emoji} onClick={() => setTagEmoji(emoji)}>{emoji}</button>)}</div>
      </div>
      <button className="primary-button full-button" disabled={saving || tooShort}>{saving ? "Нэмж байна…" : "Шошго нэмэх"}</button>
    </form>
    <button className="icon-button" type="button" aria-label="Хаах" onClick={close}>×</button>
  </dialog>;
}
