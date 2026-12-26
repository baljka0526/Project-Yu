import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import back from "../Illustration and icons/Left Chevron.svg";
import photo from "./assets/review-photo.svg";
import check from "./assets/review-check.svg";
import rule from "./assets/review-rule.svg";
import locationIcon from "./assets/location.svg";
import { Loader } from "./Loader";
import { TagForm, NewTagButton, usePrefixMatches } from "./TagForm";
import { createFoodTag, castTagVote, loadTags, publishReview, restaurantMenu, searchRestaurants, type RestaurantSuggestion } from "./lib/repository";
import { isSupabaseConfigured } from "./lib/supabase";
import { validateReviewImages } from "./lib/review-images";
import { formatPriceInput, priceDigits } from "./lib/review-price";
import { parseGoogleMapsLocation, type MapLocation } from "./lib/map-location";
import type { Food } from "./types";

const PlaceMap = lazy(() => import("./NewPlace"));
const draftKey = "oroi:review-draft";
type Step = "restaurant" | "menu" | "food" | "location" | "comment";
type Tag = { name: string; emoji: string };
type Draft = {
  restaurant: string; restaurantId?: string; foodName: string; foodId?: string;
  price: string; point: MapLocation | null; address: string; body: string;
  tags: Tag[]; imageName?: string;
};
type Resume = { step?: Step; query?: string; priceInput?: string };

function initialDraft(food: Food | null): Draft & Resume {
  const menu = !food && window.history.state?.reviewMenu;
  if (menu?.restaurantId) return { ...menu, foodName:"", price:"", point:null, body:"", tags:[] };
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? "null");
    if (saved && saved.foodId === food?.id && (saved.step || (saved.restaurant && saved.foodName && saved.body))) {
      return { ...saved, tags: saved.tags ?? [], point: saved.point ?? parseGoogleMapsLocation(saved.mapsUrl ?? "") };
    }
  } catch { /* Start again if session storage is unavailable. */ }
  return {
    restaurant: food?.restaurant.replace(" · Жишээ мэдээлэл", "") ?? "", restaurantId: food?.restaurantId,
    foodName: food?.name ?? "", foodId: food?.id, address: food?.address ?? "", point: null,
    price: food?.priceMin ? String(food.priceMin) : "", body: "", tags: []
  };
}

function AddNew({ food, disabled, onClick }: { food?: boolean; disabled?: boolean; onClick: () => void }) {
  return <button className="review-add" type="button" disabled={disabled} onClick={onClick}>
    <span><strong>Шинээр нэмэх</strong>{food ? "Жагсаалтад байхгүй хоолыг нэмнэ." : "Хайсан газар тань олдохгүй бол нэрийг нь бичээд энд дарна уу."}</span>
    <span aria-hidden="true">+</span>
  </button>;
}

function MenuCard({ food, open }: { food: Food; open: () => void }) {
  const author = food.originalReview;
  const quote = food.quote || author?.body;
  return <button className="menu-card" type="button" onClick={open}>
    <span><strong>{food.restaurant}</strong>{food.name}</span>
    <span className="menu-cover">
      {food.photo && <img loading="lazy" src={food.photo} alt=""/>}
      {author && <small>{author.avatarUrl ? <img src={author.avatarUrl} alt=""/> : <b>{author.displayName[0]}</b>}{author.displayName}</small>}
      {quote && <span>“{quote}”</span>}
    </span>
  </button>;
}

async function submitTags(foodId: string, tags: Tag[], userId: string) {
  if (!tags.length) return;
  const existing = await loadTags(foodId, userId);
  await Promise.all(tags.map(async tag => {
    const match = existing.find(item => item.name.toLowerCase() === tag.name.toLowerCase());
    if (match?.voted) return;
    const { error } = match ? await castTagVote(match.id, userId) : await createFoodTag(foodId, tag.name, tag.emoji, userId);
    if (error) throw error;
  }));
}

export function ReviewFlow({ initialFood, userId, preview, login, navigate }: {
  initialFood: Food | null; userId?: string; preview: boolean;
  login: () => Promise<void>; navigate: (url:string) => void;
}) {
  const [draft, setDraft] = useState(() => initialDraft(initialFood));
  const [step, setStep] = useState<Step>(() => draft.step ?? (draft.body || initialFood ? "comment" : draft.restaurantId ? "menu" : "restaurant"));
  const [query, setQuery] = useState(draft.query ?? draft.restaurant);
  const [priceInput, setPriceInput] = useState(() => draft.priceInput ?? formatPriceInput(draft.price));
  const [point, setPoint] = useState(draft.point);
  const [files, setFiles] = useState<File[]>([]);
  const [addingTag, setAddingTag] = useState(false);
  const [error, setError] = useState("");
  const selectPoint = useCallback((location: MapLocation) => {
    setPoint(location);
    setError("");
  }, []);
  const [progress, setProgress] = useState("");
  const [published, setPublished] = useState<{id:string; warning?:string} | null>(null);
  const [menu, setMenu] = useState<Food[] | null>(null);
  const [retry, setRetry] = useState(0);
  const [highlight, setHighlight] = useState(-1);
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const success = useRef<HTMLDialogElement>(null);
  const matches = usePrefixMatches(query, step === "restaurant", searchRestaurants);
  const isNew = !draft.restaurantId;
  const previewOnly = import.meta.env.DEV && preview && !isSupabaseConfigured;
  // The header login redirects away without submitting this form. Keep guest edits
  // in this tab only, including the current step, but never store image contents.
  useEffect(() => {
    if (userId || previewOnly || published) return;
    function saveOnLeave() {
      if (!query && !draft.restaurant) return;
      const imageName = files.map(file => file.name).join(", ") || draft.imageName;
      try {
        sessionStorage.setItem(draftKey, JSON.stringify({...draft, point, imageName, step, query, priceInput}));
      } catch { /* Storage can be disabled. Explicit sign-in checks it before redirect. */ }
    }
    window.addEventListener("pagehide", saveOnLeave);
    return () => window.removeEventListener("pagehide", saveOnLeave);
  }, [userId, previewOnly, published, draft, point, step, query, priceInput, files]);
  const update = (patch: Partial<Draft>) => {
    setDraft(current => ({ ...current, ...patch }));
    setError("");
  };
  function go(next: Step) {
    setError(""); setHighlight(-1); setStep(next);
  }
  function openFood(id: string) {
    const { restaurant, restaurantId, address } = draft;
    // Keep only the public menu context on this history entry, never the review text.
    history.replaceState({...history.state, reviewMenu:{restaurant, restaurantId, address}}, "");
    navigate("/food/" + id);
  }
  useEffect(() => {
    if (draft.step) {
      try { sessionStorage.removeItem(draftKey); } catch { /* Already restored into the form. */ }
    }
    if (history.state?.reviewMenu) {
      const state = {...history.state};
      delete state.reviewMenu;
      history.replaceState(state, "");
    }
  }, []);
  useEffect(() => {
    window.scrollTo({top:0, behavior:"instant"});
    heading.current?.focus({preventScroll:true});
  }, [step]);
  useEffect(() => {
    if (published) success.current?.showModal();
  }, [published]);
  useEffect(() => {
    if (!draft.restaurantId || (step !== "menu" && !(step === "food" && !initialFood && !menu))) return;
    let active = true;
    setMenu(null);
    restaurantMenu(draft.restaurantId).then(items => {
      if (active) setMenu(items);
    }).catch(() => { if (active) setError("Хоолны жагсаалтыг ачаалж чадсангүй."); });
    return () => { active = false; };
  }, [step, draft.restaurantId, retry]);

  function previous() {
    if (step === "restaurant" || (step === "comment" && draft.foodId)) {
      if (window.history.state?.tastechek) window.history.back();
      else navigate(initialFood ? "/food/" + initialFood.id : "/");
      return;
    }
    if (step === "comment") go(isNew ? "location" : "food");
    else if (step === "location") go("food");
    else if (step === "food" && !isNew) go("menu");
    else go("restaurant");
  }

  async function choose(place?: RestaurantSuggestion, fromKeyboard = false) {
    if (busy.current) return;
    const name = place?.name ?? query.trim();
    if (name.length < 2) {
      document.getElementById("restaurant-name")?.focus();
      return setError("Хоолны газрын нэрийг 2–120 тэмдэгтээр оруулна уу.");
    }
    if (!place) {
      busy.current = true;
      setProgress("Шалгаж байна…");
      try {
        const places = matches.prefix === name && !matches.error ? matches.items : await searchRestaurants(name);
        const exact = places.filter(item => item.name.toLowerCase() === name.toLowerCase());
        if (fromKeyboard && exact.length === 1) place = exact[0];
        else if (fromKeyboard && places.length) {
          setHighlight(0);
          return setError("Жагсаалтаас газраа сонгоно уу. Шинэ газар бол «Шинээр нэмэх» дээр дарна уу.");
        } else if (exact.length) {
          return setError("Ийм нэртэй газар байна. Доороос сонгох эсвэл шинэ салбарын нэрийг нэмж бичнэ үү.");
        }
      } catch {
        return setError("Газрын нэрийг шалгаж чадсангүй. Дахин оролдоно уу.");
      } finally { busy.current = false; setProgress(""); }
    }
    const changed = draft.restaurantId !== place?.id || (!place && name.toLowerCase() !== draft.restaurant.toLowerCase());
    const hasEdits = draft.foodName || priceInput || draft.body || files.length || draft.tags.length || point || (draft.address && !draft.restaurantId);
    if (changed && hasEdits) {
      if (!window.confirm("Өөр газар сонговол өмнө оруулсан хоол, шүүмжийн мэдээлэл арилна. Газраа солих уу?")) {
        setQuery(draft.restaurant);
        setHighlight(-1);
        return;
      }
    }
    if (changed && draft.restaurant) {
      setPoint(null); setMenu(null); setFiles([]); setPriceInput("");
      try { sessionStorage.removeItem(draftKey); } catch { /* No stored draft. */ }
    }
    setQuery(place?.name ?? name);
    update({
      ...(changed ? {foodName:"",price:"",body:"",tags:[],point:null,imageName:undefined} : {}),
      restaurant:place?.name ?? name, restaurantId:place?.id,
      address:place ? place.address || place.city || "" : changed ? "" : draft.address
    });
    go(place ? "menu" : "food");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current || published) return;
    if (step === "restaurant") return choose(matches.items[highlight], true);
    if (step === "menu") return;
    if (step === "food") {
      const name = draft.foodName.trim();
      if (name.length < 2) return setError("Хоолны нэрийг 2–120 тэмдэгтээр оруулна уу.");
      if (!isNew && !initialFood && !menu) return go("menu");
      const duplicate = menu?.find(item => item.restaurantId === draft.restaurantId && item.name.toLowerCase() === name.toLowerCase());
      if (duplicate) return openFood(duplicate.id);
      const price = priceDigits(priceInput);
      if (!price || Number(price) < 1 || Number(price) > 2147483647)
        return setError("Үнийг эерэг бүхэл тоогоор оруулна уу. Жишээ нь ₮15,000.");
      update({foodName:name,price});
      return go(isNew ? "location" : "comment");
    }
    if (step === "location") {
      if (!point) return setError("Байршлаа сонгохын тулд газрын зураг дээр товшино уу.");
      if (!draft.address.trim()) return setError("Хаягийн тайлбараа оруулна уу.");
      update({address:draft.address.trim()});
      return go("comment");
    }
    const body = draft.body.trim();
    if (body.length < 10 || body.length > 500) return setError("Сэтгэгдэл 10–500 тэмдэгттэй байх ёстой.");
    if (!Number(draft.price)) return go("food");
    if (isNew && !point) return go("location");
    const saved = {...draft, body, point, imageName: files.map(file => file.name).join(", "), step, query, priceInput};
    if (previewOnly) {
      setPublished({id:draft.foodId ?? "", warning:"Туршилтын горим · Мэдээлэл хадгалаагүй."});
      return;
    }
    busy.current = true;
    setProgress("Нийтэлж байна…"); setError("");
    try {
      try { sessionStorage.setItem(draftKey, JSON.stringify(saved)); }
      catch { if (!userId) throw new Error("Ноорог хадгалах боломжгүй байна. Эхлээд нэвтэрнэ үү."); }
      if (!userId) return await login();
      const id = await publishReview({
        restaurant:draft.restaurant, restaurantId:draft.restaurantId, foodName:draft.foodName, foodId:draft.foodId,
        price:Number(draft.price), body, address:draft.address, ...(isNew ? point : {})
      }, files, userId, setProgress);
      try { sessionStorage.removeItem(draftKey); } catch { /* Already published. */ }
      let warning;
      try { await submitTags(id, draft.tags, userId); }
      catch { warning = "Зарим шошгыг хадгалж чадсангүй. Хоолны хуудаснаас дахин нэмээрэй."; }
      setPublished({id,warning});
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Шүүмж хадгалсангүй. Дахин оролдоно уу.");
    } finally { busy.current = false; setProgress(""); }
  }

  const title = {restaurant:"Хоолны газрын нэр", menu:"Ямар хоол байсан бэ?", food:"Хоолны нэр", location:"Байршил оруулах", comment:"Сэтгэгдэл"}[step];
  return <main className="review-page review-flow">
    <button className="tc-back" type="button" onClick={previous} disabled={!!progress}>
      <img src={back} alt=""/>{step === "menu" || step === "food" ? draft.restaurant : "Буцах"}
    </button>
    <form className="review-form" onSubmit={submit} noValidate aria-busy={!!progress}>
      <h1 ref={heading} tabIndex={-1} id="step-title">{title}</h1>
      {step === "restaurant" && <>
        <input id="restaurant-name" aria-labelledby="step-title" role="combobox" aria-controls="place-options" readOnly={!!progress}
          aria-expanded={!!matches.items.length} aria-autocomplete="list" aria-activedescendant={highlight >= 0 ? "place-"+highlight : undefined}
          autoComplete="off" placeholder="Ямар нэртэй газар байсан бэ?" maxLength={120} value={query}
          onChange={event => {
            setHighlight(-1);
            setQuery(event.target.value); setError("");
          }}
          onKeyDown={event => {
            if (event.key === "Escape") setHighlight(-1);
            const count = matches.items.length;
            if (count && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              setHighlight(event.key === "ArrowDown" ? (highlight+1)%count : highlight <= 0 ? count-1 : highlight-1);
            }
          }}/>
        <AddNew disabled={!!progress} onClick={()=>choose()}/>
        {progress && <p role="status">{progress}</p>}
        {!progress && !error && query.trim().length >= 2 && !matches.items.length && <p className="review-hint" role="status">
          {matches.error ? "Газрын хайлт амжилтгүй боллоо. Дахин оролдоно уу." : !matches.prefix ? "Хайж байна…" : "Ийм нэртэй газар олдсонгүй. «Шинээр нэмэх» дээр дарж бүртгэнэ үү."}
        </p>}
        <div id="place-options" role="listbox" aria-label="Хоолны газрууд">
          {matches.items.map((place,i) => <button key={place.id} type="button" id={"place-"+i} role="option"
            aria-selected={highlight === i} onClick={()=>choose(place)}>
            <strong>{place.name}</strong>{place.address || place.city}
          </button>)}
        </div>
      </>}
      {step === "menu" && <>
        <p className="review-hint menu-help">Бүртгэлтэй хоолоо сонговол дэлгэрэнгүй хуудсанд нь сэтгэгдэл бичиж болно.</p>
        <AddNew food disabled={!menu} onClick={()=>go("food")}/>
        {error ? <button className="text-action" type="button" onClick={()=>{setError(""); setRetry(r=>r+1)}}>Дахин оролдох</button>
          : !menu ? <Loader/> : menu.length ? <div className="review-menu">
            {menu.map(item => <MenuCard key={item.id} food={item} open={()=>openFood(item.id)}/>)}
          </div> : <p role="status">Одоогоор бүртгэлтэй хоол байхгүй байна.</p>}
      </>}
      {step === "food" && <>
        <input name="food_name" aria-labelledby="step-title" placeholder="Өвчүүтэй цуйван уу?" maxLength={120}
          value={draft.foodName} onChange={e=>update({foodName:e.target.value})} required/>
        <label className="review-label">Хоолны үнэ
          <span className="price-input"><span aria-hidden="true">₮</span>
            <input name="price" inputMode="numeric" autoComplete="off" required placeholder="Жишээ нь 15,000"
              defaultValue={priceInput} onInput={e=>{
                const input = e.currentTarget;
                const action = e.nativeEvent as InputEvent;
                const editing = action.inputType?.startsWith("delete") || (action.inputType === "insertText" && /^\d$/.test(action.data ?? ""));
                formatPriceWhileTyping(input, editing && priceDigits(priceInput) !== null);
                setPriceInput(input.value); setError("");
              }}/>
          </span>
        </label>
      </>}
      {step === "location" && <>
        <div>
          <Suspense fallback={<Loader/>}><PlaceMap point={point} onPoint={selectPoint}/></Suspense>
          {!point && error && <span className="field-error" role="alert">{error}</span>}
        </div>
        <div className="review-address">
          <label className="review-label">Хаягийн тайлбар
            <input name="address" value={draft.address} maxLength={240} required onChange={e=>update({address:e.target.value})}
              placeholder="Хэн ч уншсан ойлгомжтой байдлаар бичээрэй."/>
          </label>
          {point && error && <span className="field-error" role="alert">{error}</span>}
        </div>
      </>}
      {step === "comment" && <>
        <p className="review-hint review-context">{draft.restaurant} · {draft.foodName} · ₮{formatPriceInput(draft.price)}</p>
        <div>
        <div className="comment-box">
          <textarea aria-labelledby="step-title" aria-describedby="comment-length" name="body" value={draft.body} onChange={e=>update({body:e.target.value})}
            required disabled={!!progress} minLength={10} maxLength={500} placeholder="Сэтгэгдэл бичих" rows={3}/>
          <label className="photo-upload">
            <input type="file" aria-label="Шүүмжийн зураг нэмэх" multiple disabled={!!progress || files.length >= 5}
              accept="image/png,image/jpeg,image/webp" onChange={e=>{
                const next = [...files, ...Array.from(e.target.files ?? [])];
                e.target.value = "";
                const invalid = validateReviewImages(next);
                if (invalid) return setError(invalid);
                setFiles(next); setError("");
              }}/>
            <span><img src={photo} alt=""/>Зураг оруулах {files.length}/5</span>
          </label>
          {files.length > 0 && <ReviewImagePreviews files={files} onRemove={index=>{
            if (!progress) {setFiles(current=>current.filter((_,i)=>i!==index)); setError("");}
          }}/>}
        </div>
        <p className="review-hint review-length" id="comment-length">
          {error ? <span className="field-error" role="alert">{error}</span> : <span>Доод тал нь 10 тэмдэгт</span>}
          <span>{draft.body.length} / 500</span>
        </p>
        </div>
        {!userId && !previewOnly && <p className="review-hint">«Нийтлэх» товчийг дарахад нэвтрэх цонх нээгдэнэ.{files.length > 0 && " Нэвтэрсний дараа зургаа дахин сонгоорой."}</p>}
        {draft.imageName && !files.length && <p className="helper-copy">Нэвтрэхэд зураг дагалдаж ирэхгүй тул “{draft.imageName}”-ээ дахин сонгоно уу.</p>}
        <div className="review-tags">
          <strong>Танд таалагдсан уу?</strong>
          <p className="helper-copy">Хүсвэл «Дахиад идмээр», «Хэт давстай» гэх мэт шошго нэмээрэй.</p>
          <div className="tag-list">
            <NewTagButton onClick={()=>{if(!progress)setAddingTag(true)}}/>
            {draft.tags.map(tag => <button className="draft-tag" type="button" key={tag.name} disabled={!!progress}
              onClick={()=>update({tags:draft.tags.filter(t=>t!==tag)})} aria-label={tag.name+" шошгыг хасах"}>{tag.emoji} {tag.name} ×</button>)}
          </div>
        </div>
      </>}
      {step !== "location" && step !== "comment" && error && <span className="field-error" role="alert">{error}</span>}
      {step !== "restaurant" && step !== "menu" && <button className="primary-button review-next" type="submit"
        disabled={!!progress || !!published}>{progress || (step === "comment" ? "Нийтлэх" : "Үргэлжлүүлэх")}</button>}
    </form>
    {addingTag && <TagForm close={()=>setAddingTag(false)} onAdd={(name,emoji)=>{
      const tags = draft.tags.filter(tag => tag.name.toLowerCase() !== name.toLowerCase());
      update({tags:[...tags,{name,emoji}]}); setAddingTag(false);
    }}/>}
    {published && <dialog ref={success} aria-labelledby="review-success" className="review-success" onCancel={()=>navigate("/")}>
      <div className="success-icon"><img src={check} alt=""/></div>
      <h2 id="review-success">Шүүмж амжилттай нийтлэгдлээ</h2>
      <p>Таны шүүмж бусдад амттай сонголт хийхэд тусална. Баярлалаа!</p>
      <div className="review-receipt">
        <strong>{draft.restaurant}</strong><small>{draft.foodName}</small>
        <p>“{draft.body.trim()}”</p>
        {draft.address && <><img src={rule} alt=""/><span><img src={locationIcon} alt=""/>{draft.address}</span></>}
      </div>
      {published.warning && <p role="status">{published.warning}</p>}
      {published.id && <button className="primary-button" onClick={()=>navigate("/food/"+published.id)}>Шүүмж харах</button>}
      <button className={published.id ? "secondary-button" : "primary-button"} onClick={()=>navigate("/")}>Хаах</button>
    </dialog>}
  </main>;
}

function formatPriceWhileTyping(input: HTMLInputElement, editing: boolean) {
  const digitsBeforeCaret = input.value.slice(0, input.selectionStart ?? input.value.length).replace(/\D/g, "").length;
  const formatted = formatPriceInput(editing ? input.value.replaceAll(",", "") : input.value);
  if (formatted === input.value) return;
  input.value = formatted;
  if (digitsBeforeCaret === 0) { input.setSelectionRange(0, 0); return; }
  let position = 0;
  let seen = 0;
  while (position < formatted.length && seen < digitsBeforeCaret) {
    if (/\d/.test(formatted[position])) seen++;
    position++;
  }
  input.setSelectionRange(position, position);
}

function ReviewImagePreviews({ files, onRemove }: { files: File[]; onRemove: (index: number) => void }) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const next = files.map(file => URL.createObjectURL(file));
    setUrls(next);
    return () => next.forEach(url => URL.revokeObjectURL(url));
  }, [files]);
  return <div className="review-image-previews">{files.map((file, index) => <div key={`${file.name}-${index}`}>
    <img src={urls[index]} alt={file.name} /><button type="button" aria-label={`${index + 1}-р зургийг хасах`} onClick={() => onRemove(index)}>×</button>
  </div>)}</div>;
}
