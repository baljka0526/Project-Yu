import backIcon from "../Illustration and icons/Left Chevron.svg";
import reviewIcon from "../Illustration and icons/Шүүмж.svg";
import logoutIcon from "../Illustration and icons/Logout.svg";
import postIcon from "../Illustration and icons/Post.svg";
import crossIcon from "../Illustration and icons/Cross.svg";
import homeIcon from "../Illustration and icons/Home.svg";
import quizIcon from "../Illustration and icons/Quiz.svg";
import editIcon from "../Illustration and icons/Edit.svg";
import { profiles } from "./data/quiz";
import { Quiz, QuizBanner, Dock } from "./Quiz";
import shuffle from "../Illustration and icons/Shuffle.svg";
import { Loader, PullRefresh } from "./Loader";
import {parseGoogleMapsLocation,googleMapsSearchUrl,type MapLocation} from "./lib/map-location";
import { createPortal } from "react-dom";
import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import commentIcon from "./assets/comment.svg";
import shareIcon from "./assets/share.svg";
import locationIcon from "./assets/location.svg";
import arrowIcon from "../Arrow.svg";
import restaurantIcon from "../Restaurant.svg";
import logo from "../Logo_Transparent.svg";
import { foodGallerySlides } from "./lib/food-gallery";
import { uniqueImages, validateReviewImages } from "./lib/review-images";
import { ShareDialog, foodShareUrl } from "./ShareDialog";
import { privacySections, termsSections, legalUpdated, legalContact } from "./data/legal";
import { demoFoods, ratingLabels } from "./data/demo";
import { distanceKm, walkingMinutes } from "./lib/discovery";
import type { DiscoveryTab } from "./lib/discovery";
import { loadFoodPage, loadFoodCards, loadSavedFoodIds, setFoodSaved, publishReview, loadOwnReactions, searchRestaurants, searchTagSuggestions, searchDiscoverySuggestions, addReviewReply, removeTagVote, castTagVote, createFoodTag, ensureFoodForReview, loadCommentVotes, saveCommentVote, loadFoodComments, postFoodComment, deleteFoodWithReviews, recordReviewShare, loadMyReviews, loadReviews, loadTags, voteOnFood, voteOnReview } from "./lib/repository";
import type { FoodPageOptions, RestaurantSuggestion, DiscussionVoteCount, FoodComment, FoodTag, TagSuggestion, DiscoverySuggestion } from "./lib/repository";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import type { Food, FoodSlide, Review, UserLocation } from "./types";

type Screen = "quiz" | "home" | "search" | "results" | "detail" | "review" | "my-reviews" | "saved" | "privacy" | "terms";
type Route = { screen: Screen; foodId?: string };
type User = { id: string; email?: string; user_metadata?: Record<string, any> };
const NewPlace = lazy(() => import("./NewPlace"));

function parseRoute(): Route {
  const path = window.location.pathname.replace(/\/$/, "") || "/";
  if (path === "/my-reviews") return { screen: "my-reviews" };
  if (path === "/quiz" || path === "/invite") return { screen: "quiz" };
  if (path === "/saved") return { screen: "saved" };
  if (path === "/privacy") return { screen: "privacy" };
  if (path === "/terms") return { screen: "terms" };
  if (path === "/search") return { screen: "search" };
  if (path === "/results") return { screen: "results" };
  if (path === "/review") return { screen: "review", foodId: new URLSearchParams(location.search).get("food") ?? undefined };
  const detail = path.match(/^\/(?:food|share)\/([^/]+)$/);
  if (detail) return { screen: "detail", foodId: decodeURIComponent(detail[1]) };
  return { screen: "home" };
}

const money = (min: number, max: number) => {
  const low = new Intl.NumberFormat("mn-MN").format(min);
  const high = new Intl.NumberFormat("mn-MN").format(max);
  return min === max ? `₮${low}` : `₮${low} - ₮${high}`;
};

function formatPriceInput(value: string) {
  const digits = value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function formatPriceWhileTyping(input: HTMLInputElement) {
  const digitsBeforeCaret = input.value.slice(0, input.selectionStart ?? input.value.length).replace(/\D/g, "").length;
  const formatted = formatPriceInput(input.value);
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

const discoveryTabs = [
  { id: "nearby", label: "Надтай ойр" },
  { id: "budget", label: "Санхүүд хэмнэлттэй" },
] as const;

const locationMaxAge = 5 * 60 * 1000;
const recentSearchesKey = "tastechek:recent-searches";
const recentSearchesLimit = 6;
const tagEmojis = ["😊", "😍", "😏", "🔥", "👍", "😐", "🤔", "👎", "😣", "🤢"];

function readRecentSearches(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(recentSearchesKey) ?? "[]");
    return Array.isArray(stored)
      ? stored.filter((term): term is string => typeof term === "string" && Boolean(term.trim())).slice(0, recentSearchesLimit)
      : [];
  } catch {
    return [];
  }
}

function readResultsState() {
  const params = new URLSearchParams(window.location.search);
  const price = Number(params.get("maxPrice"));
  const distance = Number(params.get("maxDistance"));
  return {
    query: params.get("query") ?? "",
    maxPrice: price === 20000 || price === 40000 ? price : null,
    maxDistance: distance === 5 || distance === 15 || distance === 30 ? distance : null,
    tab: params.get("sort") === "budget" ? "budget" as DiscoveryTab : "nearby" as DiscoveryTab,
  };
}

function resultsPath(query: string, maxPrice: number | null, maxDistance: number | null, tab: DiscoveryTab) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("query", query.trim());
  if (maxPrice != null) params.set("maxPrice", String(maxPrice));
  if (maxDistance != null) params.set("maxDistance", String(maxDistance));
  if (tab !== "nearby") params.set("sort", tab);
  return `/results${params.size ? `?${params}` : ""}`;
}

function mongolianDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : `${date.getFullYear()} оны ${date.getMonth() + 1} сарын ${date.getDate()}`;
}

function isRecentLocation(location: UserLocation | null) {
  return location?.timestamp != null && location.latitude != null && location.longitude != null
    && Date.now() - location.timestamp <= locationMaxAge;
}

function walkingLabel(food: Food, location: UserLocation | null) {
  const minutes = walkingMinutes(food, location);
  return minutes === null ? "Байршил" : `${minutes} мин (Алхаад)`;
}

function foodMapsUrl(food: Food) {
  const query = food.latitude != null && food.longitude != null
    ? `${food.latitude},${food.longitude}`
    : [food.restaurant.replace(" · Жишээ мэдээлэл", ""), food.address || food.city].filter(Boolean).join(" ");
  return googleMapsSearchUrl(query);
}

function useNavigation() {
  const [route, setRoute] = useState<Route>(() => parseRoute());
  useEffect(() => {
    const onPop = () => setRoute(parseRoute());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const navigate = (path: string) => {
    window.history.pushState({ tastechek: true }, "", path);
    setRoute(parseRoute());
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return { route, navigate };
}

function previewFoodImages(foods: Food[]): Food[] {
  return import.meta.env.DEV && new URLSearchParams(window.location.search).get("preview") === "no-image"
    ? foods.map(food => ({ ...food, photo: "" })) : foods;
}

function useHeaderScroll(route: Route["screen"]) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setHidden(false);
    if (route === "home") return;

    let lastY = Math.max(0, window.scrollY);
    const handleScroll = () => {
      const y = Math.max(0, window.scrollY);
      const delta = y - lastY;
      if (y > 0 && Math.abs(delta) < 8) return;

      lastY = y;
      setHidden(y > 0 && delta > 0);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [route]);

  return hidden;
}

export default function App() {
  const { route, navigate } = useNavigation();
  const headerHidden = useHeaderScroll(route.screen);
  const [foods, setFoods] = useState<Food[]>([]);
  const [detailFood, setDetailFood] = useState<Food | null>(null);
  const [feedState, setFeedState] = useState({ loading: true, loadingMore: false, error: "", hasMore: false, nextOffset: 0, recommended: false });
  const [savedRetry, setSavedRetry] = useState(0);
  const [feedRetry, setFeedRetry] = useState(0);
  const feedVersion = useRef(0);
  const [detailRetry, setDetailRetry] = useState(0);
  const [detailState, setDetailState] = useState({ loading: true, error: "", notFound: false });
  const [publicationProgress, setPublicationProgress] = useState("");
  const publicationInFlight = useRef(false);
  const [user, setUser] = useState<User | null>(null);
  const [previewSignedIn, setPreviewSignedIn] = useState(() => import.meta.env.DEV && new URLSearchParams(window.location.search).get("preview") === "signed-in");
  const profileUser = user ?? (previewSignedIn ? { id: "local-preview", user_metadata: { nickname: "Шүүмжлэгч #12345" } } : null);
  const [savedFoods, setSavedFoods] = useState<{ userId: string; ids: string[] }>({ userId: "", ids: [] });
  const [savedListState, setSavedListState] = useState<"loading" | "ready" | "error">("ready");
  const [savingFoodId, setSavingFoodId] = useState<string | null>(null);
  const savedIds = savedFoods.userId === profileUser?.id ? savedFoods.ids : [];
  useEffect(() => {
    const userId = profileUser?.id;
    if (!userId) { setSavedFoods({ userId: "", ids: [] }); setSavedListState("ready"); return; }
    let cancelled = false;
    if (userId === "local-preview") {
      try { setSavedFoods({ userId, ids: JSON.parse(localStorage.getItem("oroi:preview-saved-foods") ?? "[]") }); }
      catch { setSavedFoods({ userId, ids: [] }); }
      setSavedListState("ready");
      return;
    }
    setSavedListState("loading");
    loadSavedFoodIds(userId).then(ids => { if (!cancelled) { setSavedFoods({ userId, ids }); setSavedListState("ready"); } })
      .catch(() => { if (!cancelled) { setSavedListState("error"); setToast("Хадгалсан хоолнуудыг ачаалж чадсангүй."); } });
    return () => { cancelled = true; };
  }, [profileUser?.id, savedRetry]);
  const [location, setLocation] = useState<UserLocation | null>(() => {
    try {
      const saved: UserLocation | null = JSON.parse(localStorage.getItem("oroi-location") ?? "null");
      return saved?.latitude == null || isRecentLocation(saved) ? saved : null;
    } catch { return null; }
  });
  const [query, setQuery] = useState(() => readResultsState().query);
  const [recentSearches, setRecentSearches] = useState(readRecentSearches);
  const [maxPrice, setMaxPrice] = useState<number | null>(() => readResultsState().maxPrice);
  const [maxDistance, setMaxDistance] = useState<number | null>(() => readResultsState().maxDistance);
  const [discoveryTab, setDiscoveryTab] = useState<DiscoveryTab>(() => readResultsState().tab);
  function updateRecentSearches(terms: string[]) {
    setRecentSearches(terms);
    try { localStorage.setItem(recentSearchesKey, JSON.stringify(terms)); } catch { /* Keep history for this visit. */ }
  }

  function runSearch(text: string) {
    const term = text.trim();
    if (term) {
      updateRecentSearches([term, ...recentSearches.filter(item => item.toLowerCase() !== term.toLowerCase())].slice(0, recentSearchesLimit));
    }
    setQuery(term);
    navigate(resultsPath(term, maxPrice, maxDistance, discoveryTab));
  }
  useEffect(() => {
    const restore = () => {
      const state = readResultsState();
      setQuery(state.query); setMaxPrice(state.maxPrice); setMaxDistance(state.maxDistance); setDiscoveryTab(state.tab);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    if (route.screen === "search" && maxDistance === 30) setMaxDistance(null);
    if (route.screen !== "results") return;
    const path = resultsPath(query, maxPrice, maxDistance, discoveryTab);
    if (`${window.location.pathname}${window.location.search}` !== path) window.history.replaceState({}, "", path);
  }, [route.screen, query, maxPrice, maxDistance, discoveryTab]);
  const [isLocating, setIsLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState("");
  const [toast, setToast] = useState("");
  const [previewType,setPreviewType]=useState(()=>import.meta.env.DEV ? sessionStorage.getItem("tc:preview-type") : null);
  const typeName = user ? user.user_metadata?.foodie_type : previewSignedIn ? previewType : null;
  const typeId = profiles.findIndex(p=>p.name===typeName);
  const saveType = useCallback(async (id:number)=>{
    const name=profiles[id].name;
    if (!user && previewSignedIn) {
      sessionStorage.setItem("tc:preview-type",name);
      setPreviewType(name);
    } else if (user && supabase) {
      try {
        const {error}=await supabase.auth.updateUser({data:{foodie_type:name}});
        if(error) throw error;
      } catch {setToast("Сонжооны төрлийг аккаунтад хадгалж чадсангүй.")}
    }
  },[user,previewSignedIn]);
  const tagVoteInFlight = useRef(false);
  const [tagVoting, setTagVoting] = useState(false);
  const [shareFood, setShareFood] = useState<Food | null>(null);
  const [detailTags, setDetailTags] = useState<FoodTag[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [showTagForm, setShowTagForm] = useState(false);
  const [showAuthHelp, setShowAuthHelp] = useState(false);
  const [reviewSuccess, setReviewSuccess] = useState(false);
  const [tagName, setTagName] = useState("");
  const [tagEmoji, setTagEmoji] = useState("😊");
  const [ownReactions, setOwnReactions] = useState<{ userId: string; food: Record<string, "up" | "down">; review: Record<string, "up" | "down"> }>({ userId: "", food: {}, review: {} });
  const reactionInFlight = useRef(false);
  const [reactionBusy, setReactionBusy] = useState(false);
  const foodSelections = ownReactions.userId === user?.id ? ownReactions.food : {};
  const reviewSelections = ownReactions.userId === user?.id ? ownReactions.review : {};
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    loadOwnReactions(user.id).then(loaded => {
      if (!cancelled) setOwnReactions(current => current.userId === user.id
        ? { userId: user.id, food: { ...loaded.food, ...current.food }, review: { ...loaded.review, ...current.review } }
        : { userId: user.id, ...loaded });
    }).catch(() => { if (!cancelled) setToast("Таны өмнөх саналуудыг ачаалж чадсангүй."); });
    return () => { cancelled = true; };
  }, [user?.id]);
  function selectReaction(kind: "food" | "review", id: string, reaction: "up" | "down" | undefined, userId: string) {
    setOwnReactions(current => {
      const next = current.userId === userId ? current : { userId, food: {}, review: {} };
      const selections = { ...next[kind] };
      if (reaction) selections[id] = reaction; else delete selections[id];
      return { ...next, [kind]: selections };
    });
  }
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewDraft, setReviewDraft] = useState<{ foodId?: string; foodName: string; restaurant: string; restaurantId?: string; address: string; manualLocation?: boolean; price?: string; mapsUrl?: string; body: string; imageName?: string } | null>(() => {
    try { return JSON.parse(sessionStorage.getItem("oroi:review-draft") ?? "null"); } catch { return null; }
  });
  const [reviewErrors, setReviewErrors] = useState<Record<string, string>>({});
  const [reviewAddress, setReviewAddress] = useState(() => reviewDraft?.address ?? "");
  const [manualLocation, setManualLocation] = useState(() => Boolean(reviewDraft?.manualLocation));
  const [reviewBody, setReviewBody] = useState(() => reviewDraft?.body ?? "");
  const [mapsUrl,setMapsUrl]=useState(() => reviewDraft?.mapsUrl ?? "");
  const activeFood = (detailFood?.id === route.foodId ? detailFood : null) ?? foods.find((food) => food.id === route.foodId) ?? null;
  const firstReview = useMemo(() => reviews.filter(review => review.foodId === activeFood?.id)
    .reduce<Review | null>((first, review) => !first || new Date(review.createdAt) < new Date(first.createdAt) ? review : first, null), [reviews, activeFood?.id]);
  const detailSlides = activeFood ? foodGallerySlides({ ...activeFood,
    originalReview: activeFood.originalReview ?? (firstReview ? { ...firstReview, id: `review:${firstReview.id}` } : undefined),
  }) : [];

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user as User | null));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user as User | null));
    return () => listener.subscription.unsubscribe();
  }, []);

  const feedOptions = useMemo<FoodPageOptions>(() => ({
    tab: discoveryTab,latitude: location?.latitude,longitude: location?.longitude,allowFallback: true,
    ...(route.screen === "results" ? {query,maxPrice,maxMinutes:maxDistance} : {}),
  }),[discoveryTab,location,route.screen,query,maxPrice,maxDistance]);
  useEffect(() => {
    if (route.screen !== "home" && route.screen !== "results") return;
    const version = ++feedVersion.current;
    setFoods([]); setFeedState({loading:true,loadingMore:false,error:"",hasMore:false,nextOffset:0,recommended:false});
    loadFoodPage(feedOptions).then(page => {
      if(version !== feedVersion.current)return;
      setFoods(previewFoodImages(page.items));
      setFeedState({loading:false,loadingMore:false,error:"",hasMore:page.hasMore,nextOffset:page.nextOffset,recommended:page.showingRecommendations});
    }).catch(()=>{if(version===feedVersion.current)setFeedState(current=>({...current,loading:false,error:"Хоолны жагсаалтыг ачаалж чадсангүй. Дахин оролдоно уу."}));});
    return ()=>{++feedVersion.current;};
  },[feedOptions,feedRetry]);
  async function loadMoreFoods() {
    if(feedState.loadingMore || !feedState.hasMore)return;
    const version=feedVersion.current;
    setFeedState(current=>({...current,loadingMore:true,error:""}));
    try {
      const page=await loadFoodPage({...feedOptions,offset:feedState.nextOffset});
      if(version!==feedVersion.current)return;
      setFoods(current=>[...current,...previewFoodImages(page.items).filter(food=>!current.some(old=>old.id===food.id))]);
      setFeedState(current=>({...current,loadingMore:false,hasMore:page.hasMore,nextOffset:page.nextOffset}));
    } catch {if(version===feedVersion.current)setFeedState(current=>({...current,loadingMore:false,error:"Дараагийн хоолнуудыг ачаалж чадсангүй. Дахин оролдоно уу."}));}
  }
  const refreshFoodData = useCallback(async () => {
    const ids=[...new Set([...foods.map(food=>food.id),...(route.foodId ? [route.foodId] : [])])];
    try {
      const cards=await loadFoodCards(ids);
      setFoods(current=>current.map(food=>cards.find(card=>card.id===food.id)).filter((food):food is Food=>Boolean(food)));
      if(route.foodId)setDetailFood(cards.find(card=>card.id===route.foodId) ?? null);
    } catch {setToast("Өгөгдлийг шинэчилж чадсангүй. Хуудсаа дахин нээнэ үү.");}
  },[foods,route.foodId]);
  useEffect(() => {
    if(!route.foodId || (route.screen!=="detail" && route.screen!=="review")) {
      setDetailFood(null);setReviews([]);setDetailTags([]);return;
    }
    let cancelled=false;
    const foodId=route.foodId;
    setDetailState({loading:true,error:"",notFound:false});
    Promise.all([loadFoodCards([foodId]),loadTags(foodId,user?.id),loadReviews(foodId)]).then(([cards,tags,nextReviews])=>{
      if(cancelled)return;
      setDetailFood(cards[0] ?? null);
      setDetailTags(tags.length ? tags : (import.meta.env.DEV && foodId.startsWith("sample-") ? ratingLabels.map((name,index)=>({id:`sample-tag-${index}`,foodId,name,emoji:["🍗","😍","😬"][index],votes:0,voted:false})) : []));
      setReviews(nextReviews);setDetailState({loading:false,error:"",notFound:!cards.length});
    }).catch(()=>{if(!cancelled)setDetailState({loading:false,error:"Хоолны мэдээллийг ачаалж чадсангүй.",notFound:false});});
    return ()=>{cancelled=true;};
  },[route.foodId,route.screen,user?.id,detailRetry]);

  useEffect(() => {
    if (route.screen === "review") {
      setReviewBody(reviewDraft?.body ?? "");
      setReviewAddress(reviewDraft?.address ?? "");
      setMapsUrl(reviewDraft?.mapsUrl ?? "");
      setManualLocation(Boolean(reviewDraft?.manualLocation));
      setReviewErrors({});
    }
    setReplyFor(null);
  }, [route.screen, route.foodId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showingRecommendations = feedState.recommended;
  const visibleFoods = foods;
  const gridRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || !("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute("data-reveal", "entered");
        observer.unobserve(entry.target);
      }
    });
    for (const card of grid.children) {
      if (card.getAttribute("data-reveal") === "entered") continue;
      card.setAttribute("data-reveal", "waiting");
      observer.observe(card);
    }
    return () => observer.disconnect();
  }, [route.screen, visibleFoods]);
  const needsLocation = discoveryTab === "nearby" && (location?.latitude == null || location.longitude == null);

  const authWithGoogle = async (returnPath?: string) => {
    if (!isSupabaseConfigured || !supabase) {
      setShowAuthHelp(true);
      return;
    }
    const destination = returnPath ?? `${window.location.pathname}${window.location.search}`;
    sessionStorage.setItem("oroi:return-path", destination);
    const redirectTo = `${window.location.origin}${destination}`;
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo, queryParams: { prompt: "select_account" } } });
    if (error) setToast(`Нэвтрэлт эхэлсэнгүй: ${error.message}`);
  };

  const toggleSavedFood = async (food: Food) => {
    if (!profileUser) { await authWithGoogle(`${window.location.pathname}${window.location.search}`); return; }
    if (savingFoodId) return;
    const userId = profileUser.id;
    const nextSaved = !savedIds.includes(food.id);
    setSavingFoodId(food.id);
    try {
      if (userId === "local-preview") {
        const ids = nextSaved ? [food.id, ...savedIds] : savedIds.filter(id => id !== food.id);
        localStorage.setItem("oroi:preview-saved-foods", JSON.stringify(ids));
      } else {
        await setFoodSaved(food.id, userId, nextSaved);
      }
      setSavedFoods(current => current.userId === userId
        ? { userId, ids: nextSaved ? [food.id, ...current.ids.filter(id => id !== food.id)] : current.ids.filter(id => id !== food.id) }
        : current);
      setToast(nextSaved ? "Хоолыг хадгаллаа." : "Хадгалсан хоолноос хаслаа.");
    } catch { setToast("Хоолыг хадгалж чадсангүй. Дахин оролдоно уу."); }
    finally { setSavingFoodId(null); }
  };

  const askLocation = () => {
    if (isLocating) return;
    if (!navigator.geolocation) { setLocationNotice("Энэ төхөөрөмж дээр байршил авах боломжгүй байна."); return; }
    setIsLocating(true);
    setLocationNotice("Таны байршлыг тогтоож байна…");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = { label: "Ойр орчим", latitude: position.coords.latitude, longitude: position.coords.longitude, timestamp: position.timestamp };
        setLocation(next);
        setIsLocating(false);
        setLocationNotice("");
        try { localStorage.setItem("oroi-location", JSON.stringify(next)); } catch { /* The position is still available for this visit. */ }
      },
      (error) => {
        setIsLocating(false);
        switch (error.code) {
          case 1:
            setLocationNotice("Ойрхон газруудыг харахын тулд хөтчийн тохиргоонд байршлын зөвшөөрлийг нээнэ үү.");
            break;
          case 2:
            setLocationNotice("Хөтөч таны байршлыг авч чадсангүй. Төхөөрөмжийн байршлын үйлчилгээ асаалттай эсэхийг шалгаарай.");
            break;
          case 3:
            setLocationNotice("Байршил тогтоох хугацаа дууслаа. Дахин оролдоно уу.");
            break;
          default:
            setLocationNotice("Байршил тогтоож чадсангүй. Дахин оролдоно уу.");
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: locationMaxAge },
    );
  };

  const selectDiscoveryTab = (tab: DiscoveryTab) => {
    setDiscoveryTab(tab);
    if (tab === "nearby" && !isRecentLocation(location)) {
      setLocation(null);
      askLocation();
    }
  };

  const [choosingAnything,setChoosingAnything]=useState(false);
  const chooseAnything = async () => {
    if(choosingAnything)return;setChoosingAnything(true);
    try {
      const page=await loadFoodPage({...feedOptions,query,maxPrice,maxMinutes:maxDistance,allowFallback:true});
      if(!page.items.length){setToast("Санал болгох хоол одоогоор алга.");return;}
      const sorted=[...page.items].sort((a,b)=>(distanceKm(a,location) ?? 1000)-(distanceKm(b,location) ?? 1000));
      const pool=sorted.slice(0,3);const winner=pool[Math.floor(Math.random()*pool.length)];
      navigate(`/food/${encodeURIComponent(winner.id)}`);
    } catch {setToast("Хоол сонгож чадсангүй. Дахин оролдоно уу.");}
    finally {setChoosingAnything(false);}
  };

  const onTagVote = async (tag: FoodTag) => {
    if (tag.id.startsWith("sample-")) { setToast("Жишээ мэдээлэл тул санал хадгалахгүй."); return; }
    if (!user) {
      sessionStorage.setItem("oroi:pending-tag-vote", JSON.stringify({ tagId: tag.id, foodId: tag.foodId }));
      await authWithGoogle(`/food/${encodeURIComponent(tag.foodId)}`); return;
    }
    if (tagVoteInFlight.current) return;
    tagVoteInFlight.current = true; setTagVoting(true);
    setDetailTags(current => current.map(item => item.id === tag.id
      ? { ...item, votes: Math.max(0, item.votes + (tag.voted ? -1 : 1)), voted: !tag.voted } : item));
    try {
      const { error } = tag.voted ? await removeTagVote(tag.id, user.id) : await castTagVote(tag.id, user.id);
      if (error) throw error;
      setToast(tag.voted ? "Саналаа буцаалаа." : "Санал нэмэгдлээ.");
    } catch {
      setDetailTags(current => current.map(item => item.id === tag.id ? tag : item));
      setToast("Санал өөрчилж чадсангүй. Дахин оролдоно уу.");
    }
    finally { tagVoteInFlight.current = false; setTagVoting(false); }
  };

  const submitTag = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!tagName.trim()) return;
    const form = document.querySelector<HTMLFormElement>(".review-form");
    const values = form ? new FormData(form) : null;
    const foodName = activeFood?.name ?? String(values?.get("food_name") ?? "").trim();
    const restaurant = activeFood?.restaurant ?? String(values?.get("restaurant") ?? "").trim();
    const address = activeFood?.address ?? String(values?.get("address") ?? "").trim();
    const restaurantId = String(values?.get("restaurant_id") ?? "") || undefined;
    if (form && !restaurantId && !manualLocation) {
      setShowTagForm(false);
      setReviewErrors(current=>({...current,restaurant:"Жагсаалтаас сонгох эсвэл шинээр нэмнэ үү."}));
      return;
    }
    if (foodName.length < 2 || restaurant.length < 2) { setShowTagForm(false); setToast("Эхлээд хоол болон газрын нэрийг оруулна уу."); return; }
    if (!user) {
      sessionStorage.setItem("oroi:pending-tag", JSON.stringify({ foodId: activeFood?.id, foodName, restaurant, restaurantId, address, name: tagName.trim(), emoji: tagEmoji }));
      await authWithGoogle(activeFood ? `/food/${encodeURIComponent(activeFood.id)}` : "/review");
      return;
    }
    setSaving(true);
    const existing = activeFood && !activeFood.demo ? { foodId: activeFood.id, restaurantId: activeFood.restaurantId, error: null } : await ensureFoodForReview({ name: foodName, restaurant, restaurantId, address, imageUrl: null });
    if (existing.error) { setSaving(false); setToast("Хоол хадгалсангүй."); return; }
    const { error } = await createFoodTag(existing.foodId, tagName, tagEmoji, user.id);
    setSaving(false);
    if (error) { setToast(error.message.includes("duplicate") ? "Ийм нэртэй шошго аль хэдийн байна." : "Шошго нэмэгдсэнгүй."); return; }
    setShowTagForm(false); setTagName("");
    const tags = await loadTags(existing.foodId, user.id); setDetailTags(tags);
    setToast("Шинэ шошго нэмэгдэж, таны санал бүртгэгдлээ.");
  };

  useEffect(() => {
    if (!user || !supabase) return;
    const pending = sessionStorage.getItem("oroi:pending-tag");
    if (!pending) return;
    try {
      const draft = JSON.parse(pending) as { foodId?: string; foodName?: string; restaurant?: string; restaurantId?: string; address?: string; name: string; emoji: string };
      sessionStorage.removeItem("oroi:pending-tag");
      const foodRequest = draft.foodId ? Promise.resolve({ foodId: draft.foodId, error: null }) : ensureFoodForReview({ name: draft.foodName ?? "", restaurant: draft.restaurant ?? "", restaurantId: draft.restaurantId, address: draft.address ?? "" });
      foodRequest.then(async (food) => {
        if (food.error) { setToast("Хоол хадгалсангүй."); return; }
        const { error } = await createFoodTag(food.foodId, draft.name, draft.emoji, user.id);
        if (error) setToast(error.message.includes("duplicate") ? "Ийм шошго аль хэдийн байна." : "Шошго нэмэгдсэнгүй.");
        else { setToast("Шинэ шошго нэмэгдлээ."); setDetailTags(await loadTags(food.foodId, user.id)); }
      });
    } catch { sessionStorage.removeItem("oroi:pending-tag"); }
  }, [user?.id]);

  useEffect(() => {
    if (!user || !supabase) return;
    const raw = sessionStorage.getItem("oroi:pending-tag-vote");
    if (!raw) return;
    try {
      const pending = JSON.parse(raw) as { tagId: string; foodId: string };
      sessionStorage.removeItem("oroi:pending-tag-vote");
      castTagVote(pending.tagId, user.id).then(async ({ error }) => {
        if (error) setToast(error.message.includes("duplicate") ? "Та энэ шошгонд аль хэдийн санал өгсөн байна." : "Санал хадгалж чадсангүй.");
        else { setToast("Санал нэмэгдлээ."); setDetailTags(await loadTags(pending.foodId, user.id)); }
      });
    } catch { sessionStorage.removeItem("oroi:pending-tag-vote"); }
  }, [user?.id]);

  const submitReviewForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const draft = {
      foodId: activeFood?.id,
      foodName: String(values.get("food_name") ?? "").trim(),
      restaurant: String(values.get("restaurant") ?? "").trim(),
      restaurantId: String(values.get("restaurant_id") ?? "") || undefined,
      address: String(values.get("address") ?? "").trim(),
      manualLocation,
      price: String(values.get("price") ?? "").replaceAll(",", "").trim(),
      mapsUrl: mapsUrl.trim(),
      body: String(values.get("body") ?? "").trim(),
      imageName: selectedImages.map(file => file.name).join(", "),
    };
    if (saving) return;
    const mapPoint=mapsUrl.trim() ? parseGoogleMapsLocation(mapsUrl) : null;
    const errors = validateReviewFields(values, selectedImages);
    if (!errors.restaurant && !draft.restaurantId && !manualLocation) errors.restaurant="Жагсаалтаас сонгох эсвэл шинээр нэмнэ үү.";
    if (manualLocation && !mapPoint) errors.address = "Газрын зураг дээр цэг сонгоно уу.";
    else if (manualLocation && !draft.address) errors.address = "Сонгосон газрын хаягийг тайлбарлана уу.";
    setReviewErrors(errors);
    if (Object.keys(errors).length) {
      form.querySelector<HTMLElement>(`[name="${Object.keys(errors)[0]}"]`)?.focus();
      return;
    }
    if (!user) {
      sessionStorage.setItem("oroi:review-draft", JSON.stringify(draft));
      setReviewDraft(draft);
      await authWithGoogle(activeFood ? `/review?food=${encodeURIComponent(activeFood.id)}` : "/review");
      return;
    }
    if(publicationInFlight.current)return;
    publicationInFlight.current=true;setSaving(true);setPublicationProgress("");
    setReviewDraft(draft);
    try {
      try {sessionStorage.setItem("oroi:review-draft",JSON.stringify(draft));} catch { /* Continue with the in-memory draft. */ }
      const existingFood=draft.foodId ? [detailFood,...foods].find(food=>food && food.id===draft.foodId && food.name===draft.foodName && food.restaurant===draft.restaurant && !food.demo) : undefined;
      const foodId=await publishReview({foodName:draft.foodName,restaurant:draft.restaurant,restaurantId:draft.restaurantId,address:draft.address,latitude:mapPoint?.latitude,longitude:mapPoint?.longitude,price:Number(draft.price),body:draft.body,foodId:existingFood?.id},selectedImages,user.id,setPublicationProgress);
      sessionStorage.removeItem("oroi:review-draft");setReviewDraft(null);setSelectedImages([]);
      navigate(`/food/${encodeURIComponent(foodId)}`);setReviewSuccess(true);
    } catch(error) {setToast(error instanceof Error ? error.message : "Шүүмж хадгалсангүй. Дахин оролдоно уу.");}
    finally {publicationInFlight.current=false;setSaving(false);setPublicationProgress("");}
  };

  const reviewReaction = async (review: Review, reaction: "up" | "down") => {
    if (!user) {
      sessionStorage.setItem("oroi:pending-review-reaction", JSON.stringify({ reviewId: review.id, foodId: review.foodId, reaction }));
      await authWithGoogle(`/food/${encodeURIComponent(review.foodId)}`); return;
    }
    if (reactionInFlight.current || reviewSelections[review.id] === reaction) return;
    reactionInFlight.current = true; setReactionBusy(true);
    const previous = reviewSelections[review.id];
    selectReaction("review", review.id, reaction, user.id);
    try {
      const { error } = await voteOnReview(review.id, user.id, reaction);
      if (error) throw error;
      setReviews(await loadReviews(review.foodId));
      await refreshFoodData();
    } catch { selectReaction("review", review.id, previous, user.id); setToast("Санал хадгалсангүй."); }
    finally { reactionInFlight.current = false; setReactionBusy(false); }
  };

  useEffect(() => {
    if (!user || !supabase) return;
    const raw = sessionStorage.getItem("oroi:pending-review-reaction");
    if (!raw) return;
    try {
      const pending = JSON.parse(raw) as { reviewId: string; foodId: string; reaction: "up" | "down" };
      sessionStorage.removeItem("oroi:pending-review-reaction");
      voteOnReview(pending.reviewId, user.id, pending.reaction).then(async ({ error }) => {
        if (error) setToast("Санал хадгалж чадсангүй.");
        else { selectReaction("review", pending.reviewId, pending.reaction, user.id); setReviews(await loadReviews(pending.foodId)); await refreshFoodData(); setToast("Санал бүртгэгдлээ."); }
      });
    } catch { sessionStorage.removeItem("oroi:pending-review-reaction"); }
  }, [user?.id]);

  const reactToFood = async (food: Food, reaction: "up" | "down") => {
    if (food.demo) { setToast("Жишээ мэдээлэлд санал хадгалахгүй."); return; }
    if (!user) {
      sessionStorage.setItem("oroi:pending-food-reaction", JSON.stringify({ foodId: food.id, reaction }));
      await authWithGoogle(`/food/${encodeURIComponent(food.id)}`); return;
    }
    if (reactionInFlight.current || foodSelections[food.id] === reaction) return;
    reactionInFlight.current = true; setReactionBusy(true);
    const previous = foodSelections[food.id];
    selectReaction("food", food.id, reaction, user.id);
    try {
      const { error } = await voteOnFood(food.id, user.id, reaction);
      if (error) throw error;
      await refreshFoodData(); setToast("Санал бүртгэгдлээ.");
    } catch { selectReaction("food", food.id, previous, user.id); setToast("Санал хадгалсангүй."); }
    finally { reactionInFlight.current = false; setReactionBusy(false); }
  };

  useEffect(() => {
    if (!user || !supabase) return;
    const raw = sessionStorage.getItem("oroi:pending-food-reaction");
    if (!raw) return;
    try {
      const pending = JSON.parse(raw) as { foodId: string; reaction: "up" | "down" };
      sessionStorage.removeItem("oroi:pending-food-reaction");
      voteOnFood(pending.foodId, user.id, pending.reaction).then(async ({ error }) => {
        if (error) setToast("Санал хадгалж чадсангүй.");
        else { selectReaction("food", pending.foodId, pending.reaction, user.id); await refreshFoodData(); setToast("Санал бүртгэгдлээ."); }
      });
    } catch { sessionStorage.removeItem("oroi:pending-food-reaction"); }
  }, [user?.id]);

  const submitReply = async (event: FormEvent<HTMLFormElement>, review: Review) => {
    event.preventDefault();
    if (!user) {
      sessionStorage.setItem("oroi:pending-reply", JSON.stringify({ reviewId: review.id, foodId: review.foodId, body: replyText }));
      await authWithGoogle(`/food/${encodeURIComponent(review.foodId)}`); return;
    }
    const { error } = await addReviewReply(review.id, user.id, replyText);
    if (error) { setToast("Хариу хадгалсангүй."); return; }
    setReplyText(""); setReplyFor(null); setReviews(await loadReviews(review.foodId)); setToast("Хариу нэмэгдлээ.");
  };

  useEffect(() => {
    if (!user || !supabase) return;
    const raw = sessionStorage.getItem("oroi:pending-reply");
    if (!raw) return;
    try {
      const pending = JSON.parse(raw) as { reviewId: string; foodId: string; body: string };
      sessionStorage.removeItem("oroi:pending-reply");
      addReviewReply(pending.reviewId, user.id, pending.body).then(async ({ error }) => {
        if (error) setToast("Хариу хадгалж чадсангүй.");
        else { setReviews(await loadReviews(pending.foodId)); setToast("Хариу нэмэгдлээ."); }
      });
    } catch { sessionStorage.removeItem("oroi:pending-reply"); }
  }, [user?.id]);


  const renderDiscoveryList = () => (
    <>
      <div className="discovery-tabs" role="tablist" aria-label="Хоол эрэмбэлэх">
        {discoveryTabs.map(({ id, label }) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={discoveryTab === id}
            aria-controls="discovery-panel"
            tabIndex={discoveryTab === id ? 0 : -1}
            onClick={() => selectDiscoveryTab(id)}
            onKeyDown={(event) => {
              let next: DiscoveryTab;
              switch (event.key) {
                case "Home": next = "nearby"; break;
                case "End": next = "budget"; break;
                case "ArrowLeft":
                case "ArrowRight": {
                  const direction = event.key === "ArrowRight" ? 1 : -1;
                  next = discoveryTabs[(discoveryTabs.findIndex(tab => tab.id === id) + direction + discoveryTabs.length) % discoveryTabs.length].id;
                  break;
                }
                default: return;
              }
              event.preventDefault();
              document.getElementById(`tab-${next}`)?.focus();
              selectDiscoveryTab(next);
            }}
          >{label}</button>
        ))}
      </div>
      <div id="discovery-panel" role="tabpanel" aria-labelledby={`tab-${discoveryTab}`}>
        {needsLocation && (route.screen !== "home" || locationNotice || isLocating) && (
          <div className="discovery-notice">
            <p role="status">{locationNotice || "Ойрхон газруудыг харахын тулд байршлаа хуваалцаарай."}</p>
            <button className="text-action" disabled={isLocating} onClick={askLocation}>Байршлаа ашиглах</button>
          </div>
        )}
        {showingRecommendations && <div className="recommendation-notice" role="status"><strong>{route.screen === "results" ? "Хайлтад тохирох хоол олдсонгүй" : "Одоогоор эрэмбэлэх хоол олдсонгүй"}</strong><p>{route.screen === "results" ? "Доорх нь өндөр үнэлгээтэй бусад хоолнууд. Таны хайлтын үг, үнэ, байршлын шүүлтүүрт тохирохгүй байж болно." : "Доорх нь өндөр үнэлгээтэй бусад хоолнууд."}</p></div>}
        {feedState.error && <div className="feed-message" role="alert"><p>{feedState.error}</p><button className="secondary-button" type="button" onClick={()=>feedState.hasMore ? void loadMoreFoods() : setFeedRetry(value=>value+1)}>Дахин оролдох</button></div>}
        {feedState.loading ? <div className="feed-loading"><Loader label="Хоолнуудыг ачаалж байна…" /></div> : visibleFoods.length ? (
          <div className="food-grid" ref={gridRef}>
            {visibleFoods.map((food) => <FoodCard key={food.id} selected={foodSelections[food.id]} busy={reactionBusy} food={food} location={location} onOpen={() => navigate(`/food/${encodeURIComponent(food.id)}`)} onReaction={(reaction) => reactToFood(food, reaction)} onShare={() => setShareFood(food)} saved={savedIds.includes(food.id)} saving={savingFoodId === food.id} onToggleSave={() => void toggleSavedFood(food)} />)}
          </div>
        ) : (
          !feedState.error && <p className="discovery-notice" role="status">Одоогоор харуулах хоол алга.</p>
        )}
        {!feedState.loading && feedState.hasMore && <div className="feed-pagination"><button type="button" className="secondary-button" disabled={feedState.loadingMore} onClick={()=>void loadMoreFoods()}>{feedState.loadingMore ? <Loader small /> : "Цааш үзэх"}</button></div>}
      </div>
    </>
  );

  const signOut = async () => {
        if (previewSignedIn && !user) { setPreviewSignedIn(false); navigate("/"); return; }
        if (!supabase) return;
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) { setToast("Гарч чадсангүй. Дахин оролдоно уу."); return; }
        setUser(null); navigate("/"); setToast("Аккаунтаас гарлаа.");
  };
  const nav = <SideLinks screen={route.screen} signedIn={!!profileUser} go={navigate} signOut={signOut}/>;
  const backButton = <button type="button" className="tc-back" onClick={()=>window.history.state?.tastechek ? window.history.back() : navigate("/")}><img src={backIcon} alt=""/>Буцах</button>;
  const profileMenu = profileUser ? <ProfileMenu key={route.screen} user={profileUser} onNavigate={navigate} onSignOut={signOut}/> : <button className="login-cta" type="button" onClick={() => void authWithGoogle()}>Нэвтрэх</button>;

  return (
    <div className="app-shell" data-page={route.screen} data-member={!!profileUser}>
      {(route.screen === "home" || route.screen === "results") &&
        <PullRefresh key={route.screen} busy={feedState.loading || feedState.loadingMore} refresh={() => setFeedRetry(v => v + 1)} />}
      {route.screen === "detail" &&
        <PullRefresh key={route.foodId} busy={detailState.loading || tagVoting} refresh={() => setDetailRetry(v => v + 1)} />}

      {["home","quiz","search","review","detail"].includes(route.screen) ? <header className="tc-header" data-scroll-hidden={headerHidden || undefined}>
        <div className="header-pattern" aria-hidden="true" />
        <div className="tc-bar">
          <a className="brand" href="/" onClick={event => {event.preventDefault(); navigate("/")}} aria-label="TasteChek нүүр хуудас">
            <img className="brand-logo" src={logo} alt=""/>
          </a>
          <button className="tc-shuffle" aria-label="Юу ч яахав" disabled={choosingAnything} onClick={()=>void chooseAnything()}><img src={shuffle} alt=""/><span>Юу ч яахав</span></button>
          {profileMenu}
        </div>
        <button className="tc-search" onClick={()=>navigate("/search")}><Icon name="search"/>Бодсон хоол байвал хайгаад үзэх юм уу?</button>
      </header> : <header className="site-header" data-scroll-hidden={headerHidden ? "true" : undefined}>
        <div className="header-pattern" aria-hidden="true" />
        <div className="header-brand-actions">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }} aria-label="TasteChek нүүр хуудас">
          <img className="brand-logo" src={logo} alt="" />
        </a>
          <button className="header-pick" disabled={choosingAnything} onClick={()=>void chooseAnything()}>Юу ч яахав</button>
        </div>
        <div className="header-actions">
          <button className="icon-button" onClick={() => navigate("/search")} aria-label="Хайх"><Icon name="search" /></button>
          {profileMenu}
        </div>
      </header>}

      {["home","quiz"].includes(route.screen) && <aside className="tc-rail">{nav}</aside>}
      {route.screen === "home" && <>
        <main className="tc-home">
          <QuizBanner compact open={()=>navigate("/quiz")}/>
          <section className="discovery-section" id="foods">
            <h2 className="feed-title">Санал болгох хоолнууд</h2>
            {renderDiscoveryList()}
          </section>
        </main>
        <Dock active="home" navigate={navigate}/>
      </>}
      {route.screen === "quiz" && <Quiz key={window.location.hash} email={user?.email} storedType={typeId} saveType={saveType} navigate={navigate} signedIn={!!profileUser} onLogin={()=>void authWithGoogle("/quiz")} notify={setToast}/>}

      {route.screen === "search" && <main className="page-wrap subpage filters-page">
        {backButton}<section className="search-heading"><h1>Ямар хоол хайж байна?</h1></section>
        <form onSubmit={event => { event.preventDefault(); runSearch(query); }}>
        <DiscoverySearch value={query} onChange={setQuery} autoFocus placeholder="Гоё тахиа ч юм уу..." />
        {recentSearches.length > 0 && <section className="recent-searches" aria-labelledby="recent-searches-heading">
          <h2 id="recent-searches-heading">Өмнөх хайлтууд</h2>
          <ul>{recentSearches.map(term => <li key={term}>
            <button type="button" className="recent-search-term" onClick={() => runSearch(term)}>
              <span className="recent-search-icon"><Icon name="history" /></span><span>{term}</span>
            </button>
            <button type="button" className="recent-search-icon" aria-label={`“${term}” хайлтыг устгах`}
              onClick={() => updateRecentSearches(recentSearches.filter(item => item !== term))}><Icon name="close" /></button>
          </li>)}</ul>
        </section>}
        <div className="filter-panel">
          <div className="filter-group"><h2>Үнэ</h2><div className="filter-options"><button type="button" className={maxPrice === null ? "selected" : ""} aria-pressed={maxPrice === null} onClick={() => setMaxPrice(null)}>Хамаагүй</button><button type="button" className={maxPrice === 20000 ? "selected" : ""} aria-pressed={maxPrice === 20000} onClick={() => setMaxPrice(20000)}>₮20,000 хүртэл</button><button type="button" className={maxPrice === 40000 ? "selected" : ""} aria-pressed={maxPrice === 40000} onClick={() => setMaxPrice(40000)}>₮40,000 хүртэл</button></div></div>
          <div className="filter-group"><h2>Байршил</h2><div className="filter-options"><button type="button" className={maxDistance === null ? "selected" : ""} aria-pressed={maxDistance === null} onClick={() => setMaxDistance(null)}>Хамаагүй</button><button type="button" className={maxDistance === 5 ? "selected" : ""} aria-pressed={maxDistance === 5} onClick={() => setMaxDistance(5)}>5 мин алхах</button><button type="button" className={maxDistance === 15 ? "selected" : ""} aria-pressed={maxDistance === 15} onClick={() => setMaxDistance(15)}>15 мин алхах</button></div></div>
          <button type="submit" className="primary-button full-button">Хайх</button>
        </div>
        </form>
      </main>}

      {route.screen === "results" && <main className="page-wrap results-page">
        <DiscoverySearch value={query} onChange={setQuery} placeholder="Өег багц" />
        {renderDiscoveryList()}
      </main>}

      {route.screen === "detail" && (!activeFood || detailState.error) && <main className="page-wrap subpage"><div className="feed-message" role={detailState.error ? "alert" : "status"}>
        <p>{detailState.error || (detailState.notFound ? "Энэ хоол устсан эсвэл олдсонгүй." : <Loader label="Хоолны мэдээллийг ачаалж байна…" />)}</p>
        {detailState.error && <button className="secondary-button" onClick={()=>setDetailRetry(value=>value+1)}>Дахин оролдох</button>}
        {detailState.notFound && <button className="secondary-button" onClick={()=>navigate("/")}>Нүүр хуудас руу буцах</button>}
      </div></main>}
      {route.screen === "detail" && activeFood && !detailState.error && <main className="page-wrap detail-page">
        <section className="detail-topline"><h1>{activeFood.restaurant.replace(" · Жишээ мэдээлэл", "")}<span>{activeFood.name}</span></h1>{activeFood.priceMin > 0 && <p className="detail-price"><span>Үнэ</span>{money(activeFood.priceMin, activeFood.priceMax)}</p>}</section>
        {detailSlides.length > 0 && <div className="detail-media"><FoodGallery key={activeFood.id} slides={detailSlides} name={activeFood.name} detail saved={savedIds.includes(activeFood.id)} saving={savingFoodId === activeFood.id} onToggleSave={() => void toggleSavedFood(activeFood)} /></div>}
        <div className="detail-info">
          <div className="food-card-reactions detail-reactions"><button aria-label="Дээш үнэлэх" aria-pressed={foodSelections[activeFood.id] === "up"} disabled={reactionBusy} onClick={() => reactToFood(activeFood, "up")}><FoodIcon name="upvote" /> {activeFood.upvotes ?? 0}</button><button aria-label="Доош үнэлэх" aria-pressed={foodSelections[activeFood.id] === "down"} disabled={reactionBusy} onClick={() => reactToFood(activeFood, "down")}><FoodIcon name="downvote" /> {activeFood.downvotes ?? 0}</button><button onClick={() => document.getElementById("reviews")?.scrollIntoView({ behavior: "smooth" })}><FoodIcon name="comment" /> {activeFood.commentCount ?? 0}</button><span className="reaction-spacer" /><button aria-label="Хуваалцах" title="Холбоос хуулсан болон хуваалцах үйлдлийн тоо" onClick={() => setShareFood(activeFood)}><FoodIcon name="share" /> {activeFood.demo ? 0 : activeFood.shareCount ?? "—"}</button></div>
          <section className="detail-ratings" aria-label="Хоолны шошго">
            <div className="tag-list">
              <NewTagButton onClick={() => setShowTagForm(true)} />
              {detailTags.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => onTagVote(tag)}
                  className={`tag-vote ${tag.voted ? "is-voted" : ""}`}
                  disabled={tagVoting} title={tag.voted ? "Саналаа буцаах" : "Санал өгөх"} aria-pressed={tag.voted}
                >
                  <span className="tag-vote-text">
                    <span className="tag-vote-name">{tag.name}</span>
                    <b>{tag.votes}</b>
                  </span>
                  <span className="tag-vote-emoji">{tag.emoji}</span>
                </button>
              ))}
            </div>
          </section>
          <div className="detail-place-rows"><div className="detail-location-row">
            <a className="detail-location location-link" href={foodMapsUrl(activeFood)} target="_blank" rel="noopener noreferrer" aria-label={`${activeFood.address || activeFood.city || activeFood.restaurant} — Google Maps дээр харах`}><FoodIcon name="location" /><div><span>{walkingLabel(activeFood, location)}</span><strong>{activeFood.address || activeFood.city}</strong></div></a>
            <a className="detail-location-action icon-button" href={foodMapsUrl(activeFood)} target="_blank" rel="noopener noreferrer" aria-label="Газрын зураг дээр байршлыг нээх"><img src={arrowIcon} alt="" /></a>
          </div>
          <div className="detail-restaurant-row">
            <img className="detail-restaurant-icon" src={restaurantIcon} alt="" />
            <div className="detail-restaurant-copy"><span>Хоолны газар</span><strong>{activeFood.restaurant.replace(" · Жишээ мэдээлэл", "")}</strong></div>
            <button type="button" className="detail-restaurant-button" onClick={() => {
              const restaurant = activeFood.restaurant.replace(" · Жишээ мэдээлэл", "").trim();
              setQuery(restaurant);
              setMaxPrice(null);
              setMaxDistance(null);
              navigate(`/results?query=${encodeURIComponent(restaurant)}`);
            }}>Бүх хоолыг харах</button>
          </div></div>


          <section className="reviews-section" id="reviews"><div className="section-heading tight"><h2>Сэтгэгдлүүд</h2></div>
            <FoodComments refreshKey={detailRetry} reviewThreadKeys={reviews.flatMap(review=>["review:"+review.id,...(review.replies ?? []).map(reply=>"reply:"+reply.id)])} key={activeFood.id} onVotesChanged={() => { void refreshFoodData(); }} foodId={activeFood.id} userId={user?.id} onLogin={() => authWithGoogle(`/food/${encodeURIComponent(activeFood.id)}`)}>
              {(thread) => reviews.length > 0 && <div className="review-list">{reviews.map((review) =>
                <ReviewCard key={review.id} selected={reviewSelections[review.id]} busy={reactionBusy} review={review} thread={thread} onReact={reviewReaction} onReply={() => setReplyFor(replyFor === review.id ? null : review.id)} />
              )}</div>}
            </FoodComments>
            {replyFor && <form className="inline-form" onSubmit={(event) => { const review = reviews.find((item) => item.id === replyFor); if (review) void submitReply(event, review); }}><button type="button" aria-label="Хариу болиулах" onClick={()=>setReplyFor(null)}><img src={crossIcon} alt=""/></button><textarea id="reply-body" aria-label="Хариу бичих" rows={1} autoFocus value={replyText} maxLength={500} onChange={(event) => setReplyText(event.target.value)} required placeholder={(reviews.find(r=>r.id===replyFor)?.displayName ?? "Шүүмжлэгч")+"-т хариулах"} /><button className="primary-button" type="submit"><img src={postIcon} alt="Хариу илгээх"/></button></form>}
          </section>
        </div>
      </main>}

      {route.screen === "my-reviews" && <MyReviews onDeleted={refreshFoodData} user={profileUser} onNavigate={navigate} onLogin={() => void authWithGoogle("/my-reviews")} />}
      {route.screen === "saved" && <SavedFoods refresh={() => setSavedRetry(v => v + 1)} user={profileUser} ids={savedIds} listState={profileUser && savedFoods.userId !== profileUser.id && savedListState !== "error" ? "loading" : savedListState} location={location} onNavigate={navigate} onLogin={() => void authWithGoogle("/saved")} onToggleSave={toggleSavedFood} savingFoodId={savingFoodId} />}

      {route.screen === "review" && <main className="page-wrap subpage review-page">
        {backButton}<section className="search-heading"><h1>За, ямар байсан?</h1><p>Шинэ хоолны газар, хоолны шүүмж нэмээрэй.</p></section>
        <form className="review-form" noValidate onSubmit={submitReviewForm} key={activeFood?.id ?? "new"}
          onInput={(event) => { const name = (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ? event.target.name : ""); if (name) setReviewErrors(current => ({ ...current, [name]: "" })); }}
          onBlur={(event) => {
            const name = (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ? event.target.name : "");
            if (!name || name === "restaurant_id") return;
            const error = validateReviewFields(new FormData(event.currentTarget), selectedImages)[name] ?? "";
            setReviewErrors(current => ({ ...current, [name]: error }));
          }}>
          <Field label="Хоолны нэр" required errorId="food_name-error" error={reviewErrors.food_name}><input aria-invalid={Boolean(reviewErrors.food_name)} aria-describedby="food_name-error" minLength={2} maxLength={120} name="food_name" defaultValue={reviewDraft?.foodName ?? activeFood?.name ?? ""} placeholder="Өвчүүтэй цуйван уу?" required /></Field>
          <RestaurantSearch key={activeFood?.id ?? "new"} initialName={reviewDraft?.restaurant ?? activeFood?.restaurant.replace(" · Жишээ мэдээлэл", "") ?? ""}
            initialId={reviewDraft?.restaurantId ?? (activeFood && !activeFood.demo ? activeFood.restaurantId : undefined)} error={reviewErrors.restaurant}
            draftPlace={manualLocation ? {address:reviewAddress,point:parseGoogleMapsLocation(mapsUrl)} : undefined}
            onNameChange={() => { setMapsUrl(""); setReviewAddress(""); setManualLocation(false); }}
            onSelect={(restaurant) => {
              if (!restaurant.id) setToast(manualLocation ? "Газрын мэдээлэл шинэчлэгдлээ." : "Шинэ газар шүүмжид амжилттай нэмэгдлээ.");
              setReviewAddress(restaurant.address || restaurant.city || "");
              setMapsUrl(restaurant.latitude != null && restaurant.longitude != null ? googleMapsSearchUrl(`${restaurant.latitude},${restaurant.longitude}`) : "");
              setManualLocation(!restaurant.id);
              setReviewErrors(current => ({ ...current, restaurant: "", address: "" }));
            }} />
          <Field label="Хоолны үнэ" required errorId="price-error" error={reviewErrors.price}><div className="price-input"><span aria-hidden="true">₮</span><input name="price" type="text" inputMode="numeric" autoComplete="off" required
            defaultValue={formatPriceInput(reviewDraft?.price ?? (activeFood && activeFood.priceMin > 0 ? String(activeFood.priceMin) : ""))}
            onInput={event => formatPriceWhileTyping(event.currentTarget)}
            aria-invalid={Boolean(reviewErrors.price)} aria-describedby="price-error" placeholder="Хэд байсан бэ?" /></div></Field>
          <input type="hidden" name="address" value={reviewAddress}/>
          {reviewErrors.address && <span role="alert" className="field-error">{reviewErrors.address}</span>}
          <div className="field-block comment-field"><label htmlFor="review-body">Сэтгэгдэл<RequiredMark /></label><div className="comment-box"><textarea id="review-body" aria-invalid={Boolean(reviewErrors.body)} aria-describedby={reviewErrors.body ? "body-error" : undefined} name="body" value={reviewBody} onChange={(event) => setReviewBody(event.target.value)} required minLength={10} maxLength={500} placeholder="Сэтгэгдэл бичих" rows={3} /><label className="photo-upload"><input name="image" aria-label="Шүүмжийн зураг нэмэх" aria-describedby="review-images-error" aria-invalid={Boolean(reviewErrors.image)} type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={(event) => {
              const next = [...selectedImages, ...Array.from(event.target.files ?? [])];
              const error = validateReviewImages(next);
              setReviewErrors(current => ({ ...current, image: error }));
              if (!error) setSelectedImages(next);
              event.target.value = "";
            }} /><span><Icon name="image" />Зураг оруулах ({selectedImages.length}/5)</span></label><ReviewImagePreviews files={selectedImages} onRemove={index => { setSelectedImages(files => files.filter((_, i) => i !== index)); setReviewErrors(current => ({ ...current, image: "" })); }} /></div></div>
          {reviewErrors.body && <p className="field-error" id="body-error" role="alert">{reviewErrors.body}</p>}
          {reviewErrors.image && <p id="review-images-error" className="field-error" role="alert">{reviewErrors.image}</p>}
          {reviewDraft?.imageName && !selectedImages.length && <p className="helper-copy">Google нэвтрэхэд зураг дагалдаж ирэхгүй тул “{reviewDraft.imageName}”-ээ дахин сонгоно уу.</p>}
          <span className="character-count">{reviewBody.length} / 500</span>
          <div className="field-block"><span>Танд таалагдсан уу?</span><p className="helper-copy">Шошго гэдэг нь тухайн хоолны үнэлгээг хэлнэ. Жишээ нь: Таалагдаагүй бол “Заваан амттай” гэдэг шошго нэмж болно.</p><div className="tag-list"><NewTagButton onClick={() => setShowTagForm(true)} />{detailTags.map((tag) => <button key={tag.id} type="button" className={`tag-vote ${tag.voted ? "is-voted" : ""}`} disabled={tagVoting} title={tag.voted ? "Саналаа буцаах" : "Санал өгөх"} aria-pressed={tag.voted} onClick={() => onTagVote(tag)}><span>{tag.emoji}</span><b>{tag.name}</b><small>{tag.votes}</small></button>)}</div></div>
          <div className="review-form-actions">
            <button type="button" className="secondary-button full-button" onClick={() => activeFood ? navigate(`/food/${encodeURIComponent(activeFood.id)}`) : navigate("/")}>Болих</button>
            <button className="primary-button full-button" type="submit" disabled={saving}>{saving ? publicationProgress || "Нийтэлж байна…" : "Шүүмж нийтлэх"}</button>
          </div>
        </form>
      </main>}

      {(route.screen === "privacy" || route.screen === "terms") && <main className="page-wrap legal-page">
        <p className="legal-date">{import.meta.env.DEV ? "Батлуулахаар бэлдсэн төсөл · " : "Шинэчилсэн: "}{legalUpdated}</p>
        <h1>{route.screen === "privacy" ? "Нууцлалын бодлого" : "Үйлчилгээний нөхцөл"}</h1>
        {(route.screen === "privacy" ? privacySections : termsSections).map(section => <section key={section.title}><h2>{section.title}</h2>{section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}</section>)}
        <a className="text-action" href={`mailto:${legalContact}`}>{legalContact}</a>
      </main>}
      {route.screen !== "quiz" && <footer className="legal-footer">
        <p>TasteChek — Хоол, хоолны газар хайж, туршлагаа хуваалцах газар.</p>
        <nav aria-label="Үйлчилгээний мэдээлэл"><a href="/privacy" onClick={event => { event.preventDefault(); navigate("/privacy"); }}>Нууцлалын бодлого</a><a href="/terms" onClick={event => { event.preventDefault(); navigate("/terms"); }}>Үйлчилгээний нөхцөл</a></nav>
      </footer>}

      {shareFood && <ShareDialog food={shareFood} onClose={() => setShareFood(null)} onCount={count => { setFoods(current => current.map(food => food.id === shareFood.id ? { ...food, shareCount: Math.max(food.shareCount ?? 0, count) } : food)); setDetailFood(current => current?.id === shareFood.id ? { ...current, shareCount: Math.max(current.shareCount ?? 0, count) } : current); }} />}
      {showTagForm && <Modal title="Шинэ шошго" onClose={() => setShowTagForm(false)}><form className="tag-modal-form" onSubmit={submitTag}><TagNameField value={tagName} onChange={setTagName} onEmojiChange={setTagEmoji} /><div className="emoji-picker"><span>Тохирох эможи</span><p>Тохирох эможиг сонгож шошгоо нэмээрэй</p><div>{[...new Set([...tagEmojis, tagEmoji])].map((emoji) => <button type="button" className={tagEmoji === emoji ? "selected" : ""} aria-pressed={tagEmoji === emoji} key={emoji} onClick={() => setTagEmoji(emoji)}>{emoji}</button>)}</div></div><button className="primary-button full-button" disabled={saving}>{saving ? "Нэмж байна…" : "Шошго нэмэх"}</button></form></Modal>}
      {showAuthHelp && <Modal title="Google нэвтрэлт" onClose={() => setShowAuthHelp(false)}><p className="modal-description">Google нэвтрэлтийг идэвхжүүлэхийн тулд Supabase URL болон Publishable key тохируулж, Google provider-ийг холбоно. Тохиргооны заавар README-д бий.</p><button className="primary-button full-button" onClick={() => setShowAuthHelp(false)}>Ойлголоо</button></Modal>}
      {reviewSuccess && activeFood && <div className="modal-backdrop success-backdrop"><section className="success-modal" role="dialog" aria-modal="true"><div className="success-icon"><Icon name="check" /></div><h2>Шүүмж амжилттай нийтлэгдлээ</h2><p>Таны шүүмж бусдад амттай сонголт хийхэд тусална. Баярлалаа!</p><div className="success-summary"><strong>{activeFood.name} · {activeFood.restaurant}</strong><span>{activeFood.address} · {activeFood.city}</span></div><button className="primary-button full-button" onClick={() => { setReviewSuccess(false); document.getElementById("reviews")?.scrollIntoView({ behavior: "smooth" }); }}>Шүүмж харах</button><button className="secondary-button full-button" onClick={() => setReviewSuccess(false)}>Хаах</button></section></div>}
      {toast && <div role="status" className="toast"><Icon name="check" /> {toast}</div>}
    </div>
  );
}

function usePrefixMatches<T>(value: string, active: boolean, search: (prefix: string) => Promise<T[]>) {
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

function DiscoverySearch({ value, onChange, placeholder, autoFocus = false }: { value: string; onChange: (value: string) => void; placeholder: string; autoFocus?: boolean }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listId = useId();
  const result = usePrefixMatches<DiscoverySuggestion>(value, open, searchDiscoverySuggestions);
  const visible = open && !!value.trim() && (result.items.length > 0 || result.error);
  const select = (item: DiscoverySuggestion) => { onChange(item.label); setOpen(false); setActiveIndex(-1); };
  return <div className="suggestion-field discovery-search">
    <div className="search-box"><Icon name="search" /><input autoFocus={autoFocus} value={value} onChange={event => { onChange(event.target.value); setOpen(true); setActiveIndex(-1); }} onFocus={() => setOpen(true)} onBlur={event => { if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={event => {
      if (event.key === "Escape") { setOpen(false); setActiveIndex(-1); }
      if (visible && result.items.length && event.key === "ArrowDown") { event.preventDefault(); setActiveIndex(index => (index + 1) % result.items.length); }
      if (visible && result.items.length && event.key === "ArrowUp") { event.preventDefault(); setActiveIndex(index => (index <= 0 ? result.items.length : index) - 1); }
      if (event.key === "Enter" && visible && activeIndex >= 0) { event.preventDefault(); select(result.items[activeIndex]); }
    }} placeholder={placeholder} aria-label="Хоол эсвэл хоолны газар хайх" role="combobox" aria-autocomplete="list" aria-expanded={visible} aria-controls={visible ? listId : undefined} aria-activedescendant={visible && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined} /></div>
    {visible && <div className="prefix-suggestions" id={listId} role="listbox" aria-label="Хайлтын санал">
      {result.error ? <p role="status">Санал ачаалсангүй. Хайлтаа үргэлжлүүлж болно.</p> : result.items.map((item, index) => <button key={`${item.kind}:${item.label}`} id={`${listId}-${index}`} role="option" aria-selected={activeIndex === index} type="button" onMouseDown={event => event.preventDefault()} onClick={() => select(item)}><strong>{item.label}</strong><span>{item.kind === "food" ? "Хоол" : "Хоолны газар"}</span></button>)}
    </div>}
  </div>;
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
      if (event.key === "Escape") { setOpen(false); setActiveIndex(-1); }
      if (visible && result.items.length && event.key === "ArrowDown") { event.preventDefault(); setActiveIndex(index => (index + 1) % result.items.length); }
      if (visible && result.items.length && event.key === "ArrowUp") { event.preventDefault(); setActiveIndex(index => (index <= 0 ? result.items.length : index) - 1); }
      if (event.key === "Enter" && visible && activeIndex >= 0) { event.preventDefault(); select(result.items[activeIndex]); }
    }} placeholder="Жишээ нь: Дахиад идмээр" required role="combobox" aria-autocomplete="list" aria-expanded={visible} aria-controls={visible ? listId : undefined} aria-activedescendant={visible && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined} />
    {visible && <div className="prefix-suggestions" id={listId} role="listbox" aria-label="Одоо байгаа шошгууд">
      {result.error ? <p role="status">Санал ачаалсангүй. Шошгоо бичиж болно.</p> : result.items.map((item, index) => <button key={item.name} id={`${listId}-${index}`} role="option" aria-selected={activeIndex === index} type="button" onMouseDown={event => event.preventDefault()} onClick={() => select(item)}><strong>{item.emoji} {item.name}</strong><span>{item.uses} хоолонд хэрэглэсэн</span></button>)}
    </div>}
  </div>;
}

function validateReviewFields(values: FormData, files: File[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [field, label] of [["food_name", "Хоолны нэр"], ["restaurant", "Хоолны газрын нэр"]]) {
    const text = String(values.get(field) ?? "").trim();
    if (text.length < 2 || text.length > 120) errors[field] = `${label} 2–120 тэмдэгттэй байх ёстой.`;
  }
  if (String(values.get("address") ?? "").trim().length > 240) errors.address = "Хаяг 240 тэмдэгтээс хэтрэхгүй байна.";
  const price = String(values.get("price") ?? "").replaceAll(",", "").trim();
  if (!/^[0-9]+$/.test(price) || !Number.isSafeInteger(Number(price)) || Number(price) < 1 || Number(price) > 2147483647) errors.price = "Үнийг төгрөгөөр, 0-ээс их бүхэл тоогоор оруулна уу.";
  const body = String(values.get("body") ?? "").trim();
  if (!body) errors.body = "Сэтгэгдлээ бичнэ үү.";
  else if (body.length < 10 || body.length > 500) errors.body = "Сэтгэгдэл 10–500 тэмдэгттэй байх ёстой.";
  const imageError = validateReviewImages(files);
  if (imageError) errors.image = imageError;
  return errors;
}

function RestaurantSearch({ initialName, initialId, error, onSelect, onNameChange, draftPlace }: {
  draftPlace?: {address:string; point:MapLocation|null};
  initialName: string; initialId?: string; error?: string; onSelect: (restaurant: RestaurantSuggestion) => void; onNameChange: () => void;
}) {
  const [value, setValue] = useState(initialName);
  const [adding,setAdding]=useState(false);
  const [selectedId, setSelectedId] = useState(initialId ?? "");
  const [matches, setMatches] = useState<RestaurantSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  useEffect(() => {
    let cancelled = false;
    setMatches([]); setHighlighted(-1); setFailed(false);
    if (!value.trim() || selectedId || !open) { setLoading(false); return; }
    setLoading(true);
    const timer = window.setTimeout(() => {
      const lookup = import.meta.env.DEV && !isSupabaseConfigured
        ? Promise.resolve(demoFoods.filter(food=>food.restaurant.toLowerCase().startsWith(value.trim().toLowerCase())).map(food=>({
            id:food.restaurantId || food.id,name:food.restaurant.replace(" · Жишээ мэдээлэл",""),address:food.address,city:food.city,latitude:food.latitude,longitude:food.longitude
          })))
        : searchRestaurants(value);
      lookup.then(data => { if (!cancelled) setMatches(data); })
        .catch(() => { if (!cancelled) setFailed(true); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [value, selectedId, open]);
  const choose = (restaurant: RestaurantSuggestion) => {
    setValue(restaurant.name); setSelectedId(restaurant.id); setOpen(false); onSelect(restaurant);
  };
  const expanded = open && Boolean(value.trim()) && !selectedId && !draftPlace;
  return <div className="field-block restaurant-search" onBlur={event=>{
    if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);
  }}>
    <label htmlFor="restaurant-name">Хоолны газрын нэр<RequiredMark /></label>
    <input id="restaurant-name" name="restaurant" role="combobox" aria-autocomplete="list" aria-expanded={expanded}
      aria-controls="restaurant-options" aria-activedescendant={highlighted >= 0 ? `restaurant-option-${highlighted}` : undefined}
      aria-invalid={Boolean(error)} aria-describedby="restaurant-error" autoComplete="off" required minLength={2} maxLength={120}
      value={value} placeholder="Ямар нэртэй газар байсан бэ?" onFocus={() => setOpen(!draftPlace)}
      readOnly={!!draftPlace} aria-haspopup={draftPlace ? "dialog" : "listbox"}
      onClick={()=>{if(draftPlace)setAdding(true)}}
      onChange={event => { setValue(event.target.value); setSelectedId(""); setOpen(true); setHighlighted(-1); onNameChange(); }}
      onKeyDown={event => {
        if (draftPlace) {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setAdding(true); }
          return;
        }
        if (event.key === "Escape") { setOpen(false); return; }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault(); setOpen(true);
          setHighlighted(index => matches.length ? (index + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length : -1);
        }
        if (event.key === "Enter" && expanded && highlighted >= 0 && matches[highlighted]) { event.preventDefault(); choose(matches[highlighted]); }
      }} />
    {draftPlace && <button className="clear-place" type="button" aria-label="Газрын сонголтыг арилгах" onClick={()=>{
      setValue(""); setOpen(false); onNameChange();
    }}>×</button>}
    <input type="hidden" name="restaurant_id" value={selectedId} />
    {expanded && <div className="restaurant-suggestions">
      <p role="status">{loading?"Хайж байна…":failed?"Хайлт амжилтгүй. Дахин оролдоно уу.":matches.length?matches.length+" газар олдлоо":"Ийм газар олдсонгүй"}</p>
      <ul role="listbox" id="restaurant-options" aria-label="Хоолны газрууд">
        {matches.map((restaurant, index) => <li key={restaurant.id} id={`restaurant-option-${index}`} role="option" aria-selected={highlighted === index}
          onPointerDown={event => event.preventDefault()} onClick={() => choose(restaurant)}>
          <strong>{restaurant.name}</strong>{(restaurant.address || restaurant.city) && <span>{[restaurant.address, restaurant.city].filter(Boolean).join(", ")}</span>}
        </li>)}
      </ul>
      <button type="button" className="add-place" onMouseDown={e=>e.preventDefault()} onClick={()=>{setOpen(false);setAdding(true)}}>
        Шинээр нэмэх<span>Ийм газар байхгүй байвал шинээр нэмэх боломжтой</span>
      </button>
    </div>}
    {adding && createPortal(<Suspense fallback={<Loader/>}><NewPlace initialName={value} draftPlace={draftPlace} close={()=>setAdding(false)} select={(name,address,point)=>{
      choose({id:"",name,address,city:"",...point});setAdding(false);
    }}/></Suspense>,document.body)}
    {error && <span className="field-error" id="restaurant-error" role="alert">{error}</span>}
  </div>;
}

function SideLinks({screen,signedIn,go,signOut}: {screen?:Screen; signedIn:boolean; go:(path:string)=>void; signOut:()=>Promise<void>}) {
  const [busy,setBusy] = useState(false);
  return <nav className="side-links" aria-label="Хэрэглэгчийн цэс">
    {screen && <>
      <button aria-current={screen==="home"?"page":undefined} onClick={()=>go("/")}><span style={{maskImage:"url("+JSON.stringify(homeIcon)+")"}}/>Нүүр</button>
      <button aria-current={screen==="quiz"?"page":undefined} onClick={()=>go("/quiz")}><span style={{maskImage:"url("+JSON.stringify(quizIcon)+")"}}/>Сонжоо</button>
    </>}
    {signedIn && <>
      {screen && <hr/>}
      <button onClick={()=>go("/my-reviews")}><img src={reviewIcon} alt=""/>Миний шүүмжүүд</button>
      <button onClick={()=>go("/saved")}><Icon name="heart"/>Хадгалсан</button>
    </>}
    <button className="side-write" onClick={()=>go("/review")}><img src={editIcon} alt=""/>Шүүмж бичих</button>
    {signedIn && <button className="side-exit" disabled={busy} onClick={async()=>{setBusy(true);try {await signOut()} finally {setBusy(false)}}}><img src={logoutIcon} alt=""/>{busy?"Гарч байна…":"Гарах"}</button>}
  </nav>;
}

function ProfileMenu({ user, onNavigate, onSignOut }: { user: User; onNavigate: (path: string) => void; onSignOut: () => Promise<void> }) {
  const [open, setOpen] = useState(false);

  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const avatar = user.user_metadata?.avatar_url as string | undefined;
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(false); };
    const closeEscape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => { document.removeEventListener("pointerdown", closeOutside); document.removeEventListener("keydown", closeEscape); };
  }, [open]);
  const go = (path: string) => { setOpen(false); onNavigate(path); };
  return <div className="profile-menu" ref={container}>
    <button ref={trigger} className="profile-trigger" type="button" aria-expanded={open} aria-controls="profile-panel" aria-label="Профайл цэс" onClick={() => setOpen(!open)}>
      <span className="profile-avatar">{avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" /> : <Icon name="user" />}</span>
    </button>
    {open && <button className="profile-shade" type="button" aria-label="Цэс хаах" onClick={()=>setOpen(false)}/>}
    {open && <div className="profile-panel" id="profile-panel">
      <SideLinks signedIn go={go} signOut={async()=>{await onSignOut();setOpen(false)}}/>
    </div>}
  </div>;
}

function SavedFoods({ refresh, user, ids, listState, location, onNavigate, onLogin, onToggleSave, savingFoodId }: {
  refresh: () => void; user: User | null; ids: string[]; listState: "loading" | "ready" | "error"; location: UserLocation | null; onNavigate: (path: string) => void;
  onLogin: () => void; onToggleSave: (food: Food) => Promise<void>; savingFoodId: string | null;
}) {
  const [items, setItems] = useState<Food[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const idsKey = ids.join(",");
  const requestKey = `${user?.id ?? ""}:${idsKey}`;
  const [loadedKey, setLoadedKey] = useState("");
  useEffect(() => {
    let cancelled = false;
    if (!user || !ids.length || listState !== "ready") { setItems([]); setLoading(false); return; }
    setLoading(true); setError(false);
    loadFoodCards(ids).then(cards => {
      if (!cancelled) { setItems(ids.map(id => cards.find(card => card.id === id)).filter((food): food is Food => Boolean(food))); setLoadedKey(requestKey); }
    }).catch(() => { if (!cancelled) { setError(true); setLoadedKey(requestKey); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [user?.id, idsKey, listState]);
  return <main className="page-wrap subpage saved-page">
    {user && <PullRefresh busy={loading || listState === "loading" || Boolean(savingFoodId)} refresh={refresh} />}
    <h1>Хадгалсан</h1>
    {!user ? <div className="empty-state"><p>Хадгалсан хоолуудаа харахын тулд нэвтэрнэ үү.</p><button className="text-action" onClick={onLogin}>Google-ээр нэвтрэх</button></div>
      : listState === "loading" || loading || (listState === "ready" && ids.length > 0 && loadedKey !== requestKey && !error) ? <Loader label="Хадгалсан хоолнуудыг ачаалж байна…" />
      : listState === "error" || error ? <p role="alert">Хадгалсан хоолнуудыг ачаалж чадсангүй. Хуудсаа дахин нээнэ үү.</p>
      : !items.length ? <div className="empty-state"><p>Одоогоор хадгалсан хоол алга.</p><button className="text-action" onClick={() => onNavigate("/")}>Хоол үзэх</button></div>
      : <div className="my-review-list">{items.map(food => <article className={`my-review-card saved-food-card ${food.photo ? "has-image" : ""}`} key={food.id}>
        {food.photo && <img className="my-review-image" src={food.photo} alt="" loading="lazy" />}
        <div className="my-review-content">
          <div className="saved-food-heading">
            <div className="my-review-heading"><button type="button" onClick={() => onNavigate(`/food/${encodeURIComponent(food.id)}`)}>{food.restaurant.replace(" · Жишээ мэдээлэл", "")} — {food.name}</button></div>
            <button className="saved-food-remove" type="button" aria-label={`${food.name} хадгалснаас хасах`} disabled={savingFoodId === food.id} onClick={() => void onToggleSave(food)}><HeartIcon /></button>
          </div>
          <p className="saved-food-price">{money(food.priceMin, food.priceMax)}</p>
          {food.quote.trim() && <p className="saved-food-quote">“{food.quote}”</p>}
          <a className="saved-food-location location-link" href={foodMapsUrl(food)} target="_blank" rel="noopener noreferrer" aria-label={`${food.address || food.city || food.restaurant} — Google Maps дээр харах`}>
            <FoodIcon name="location" /><span>{walkingLabel(food, location)}<strong>{food.address && food.address !== "Хаяг баталгаажаагүй" ? food.address : food.city}</strong></span>
          </a>
        </div>
      </article>)}</div>}
  </main>;
}

function MyReviews({ user, onNavigate, onLogin, onDeleted }: { user: User | null; onNavigate: (path: string) => void; onLogin: () => void; onDeleted: () => Promise<void> }) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof loadMyReviews>>>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(Boolean(user));
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setItems([]); setError(false);
    if (!user) { setLoading(false); return; }
    if (import.meta.env.DEV && user.id === "local-preview") {
      setItems([
        { id: "preview-review-1", foodId: "sample-chicken", foodName: "Өег багц", restaurant: "KFC", body: "Тахиа нь халуун, шаржигнуур байсан. Соус нь дажгүй, ганцаараа идэхэд яг таарсан өег порцтой юм байна.", imageUrl: demoFoods[0].photo, createdAt: "2026-12-03T10:00:00Z", upvotes: 24, downvotes: 3, commentCount: 6, shareCount: 4 },
        { id: "preview-review-2", foodId: "sample-tsuivan", foodName: "Цуйван", restaurant: "Шөлөндө", body: "Гурил нь зөөлөн, мах нь хангалттай байлаа. Захиалга хурдан гарсан. Дараа ирэхдээ давс багатай хийлгэж үзнэ ээ.", imageUrl: null, createdAt: "2026-12-02T12:00:00Z", upvotes: 18, downvotes: 1, commentCount: 2, shareCount: 3 },
      ]);
      setLoading(false); return;
    }
    setLoading(true);
    loadMyReviews(user.id).then(data => { if (!cancelled) setItems(data); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [user?.id, retry]);
  return <main className="page-wrap subpage my-reviews-page">
    {user && <PullRefresh busy={loading} refresh={() => setRetry(v => v + 1)} />}
    <div className="my-reviews-heading"><h1>Миний шүүмжүүд</h1>{user && <button className="primary-button" onClick={() => onNavigate("/review")}>+ Шинэ шүүмж бичих</button>}</div>
    {!user ? <div className="empty-state"><p>Өөрийн шүүмжүүдийг харахын тулд нэвтэрнэ үү.</p><button className="text-action" onClick={onLogin}>Google-ээр нэвтрэх</button></div>
      : loading ? <Loader label="Шүүмжүүдийг ачаалж байна…" />
      : error ? <p role="alert">Шүүмжүүдийг ачаалж чадсангүй. Хуудсаа дахин нээнэ үү.</p>
      : !items.length ? <div className="empty-state"><p>Та одоогоор шүүмж бичээгүй байна.</p><button className="text-action" onClick={() => onNavigate("/review")}>Шинэ шүүмж бичих</button></div>
      : <div className="my-review-list">{items.map(item => <article className={`my-review-card ${item.imageUrl ? "has-image" : ""}`} key={item.id}>
        {item.imageUrl && <img className="my-review-image" src={item.imageUrl} alt="Шүүмжийн зураг" loading="lazy" />}
        <div className="my-review-content"><div className="my-review-heading"><button onClick={() => onNavigate(`/food/${encodeURIComponent(item.foodId)}`)}>{item.restaurant} — {item.foodName}</button><time dateTime={item.createdAt}>{mongolianDate(item.createdAt)}</time></div>
        <p>{item.body}</p>
        <div className="my-review-footer"><div className="my-review-stats">
          <span aria-label={`${item.upvotes} дээш санал`}><FoodIcon name="upvote" />{item.upvotes}</span>
          <span aria-label={`${item.downvotes} доош санал`}><FoodIcon name="downvote" />{item.downvotes}</span>
          <button type="button" aria-label={`${item.commentCount} сэтгэгдэл харах`} onClick={() => onNavigate(`/food/${encodeURIComponent(item.foodId)}#reviews`)}><FoodIcon name="comment" />{item.commentCount}</button>
          <button type="button" aria-label="Шүүмж хуваалцах" title={item.shareCount === null ? "Хуваалцсан тоог бүртгэх тохиргоо хүлээгдэж байна" : "Хуваалцах"} onClick={async () => {
            try {
              await navigator.clipboard.writeText(foodShareUrl(item.foodId) + "#reviews");
              if (user?.id === "local-preview" && import.meta.env.DEV || user && await recordReviewShare(item.id, user.id)) {
                setItems(current => current.map(review => review.id === item.id ? { ...review, shareCount: (review.shareCount ?? 0) + 1 } : review));
              }
              setNotice("Холбоос хууллаа.");
            } catch { setNotice("Холбоос хуулж чадсангүй."); }
          }}><FoodIcon name="share" />{item.shareCount ?? "—"}</button>
        </div><button className="delete-review-button" type="button" onClick={() => setDeleteTarget(item.id)}>Устгах</button></div>
        </div>
      </article>)}</div>}
    {notice && <p role="status">{notice}</p>}
    {deleteTarget && <Modal title="Хоолыг бүх шүүмжтэй нь устгах уу?" onClose={() => { if (!deleting) setDeleteTarget(null); }}>
      <p className="modal-description">Тухайн хоолны карт, бүх хэрэглэгчийн шүүмж, сэтгэгдэл, хариу, шошго, санал болон share бүртгэл хамт устна. Буцаах боломжгүй. Хоолыг анх нэмсэн хэрэглэгч эсвэл админ энэ үйлдлийг хийх эрхтэй.</p>
      <button className="primary-button full-button" disabled={Boolean(deleting)} onClick={async () => {
        if (!user || deleting) return;
        setDeleting(deleteTarget);
        try {
          const targetFoodId = items.find(item => item.id === deleteTarget)?.foodId;
          if (!(import.meta.env.DEV && user.id === "local-preview")) await deleteFoodWithReviews(deleteTarget);
          setItems(current => current.filter(item => item.foodId !== targetFoodId)); setDeleteTarget(null); setNotice("Хоол болон бүх шүүмжийг устгалаа.");
          await onDeleted();
        } catch (error) { setNotice(error instanceof Error ? error.message : "Хоол устгасангүй. Дахин оролдоно уу."); }
        finally { setDeleting(null); }
      }}>{deleting ? "Устгаж байна…" : "Устгах"}</button>
      <button className="secondary-button full-button" disabled={Boolean(deleting)} onClick={() => setDeleteTarget(null)}>Болих</button>
    </Modal>}
  </main>;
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

function HeartIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.5a5.5 5.5 0 0 0 0-7.8Z" /></svg>;
}

function FittedFoodQuote({ body }: { body: string }) {
  const captionRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const caption = captionRef.current;
    if (!caption) return;
    const maxHeight = Number.parseFloat(getComputedStyle(caption).maxHeight);
    let measuredWidth = 0;
    const fit = () => {
      measuredWidth = caption.clientWidth;
      if (!measuredWidth) return;

      caption.style.fontSize = "";
      if (caption.scrollHeight <= maxHeight) return;

      let lower = 1;
      let upper = Number.parseFloat(getComputedStyle(caption).fontSize);
      while (upper - lower > 0.25) {
        const size = (lower + upper) / 2;
        caption.style.fontSize = `${size}px`;
        if (caption.scrollHeight <= maxHeight) lower = size;
        else upper = size;
      }
      caption.style.fontSize = `${lower}px`;
    };

    fit();
    const observer = new ResizeObserver(() => {
      if (caption.clientWidth !== measuredWidth) fit();
    });
    observer.observe(caption);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [body]);

  return <span className="food-quote-overlay" ref={captionRef}>“{body}”</span>;
}

function FoodGallery({ slides, name, detail = false, onOpen, saved, saving, onToggleSave }: { slides: FoodSlide[]; name: string; detail?: boolean; onOpen?: () => void; saved?: boolean; saving?: boolean; onToggleSave?: () => void }) {
  const [selectedKey, setSelectedKey] = useState(slides[0]?.key);
  const drag = useRef<{id:number; x:number; y:number} | null>(null);
  const dragged = useRef(false);
  const current = Math.max(0, slides.findIndex(slide => slide.key === selectedKey));
  const [offset,setOffset] = useState(0);
  const [move,setMove] = useState<{key:string; direction:number} | null>(null);
  useEffect(() => {
    if (!move) return;
    const timer = window.setTimeout(() => {
      setSelectedKey(move.key);
      setMove(null);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [move]);
  if (!slides.length) return null;
  const change = (step:number) => {
    if (move || !step) return;
    const key = slides[(current + step + slides.length) % slides.length].key;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setSelectedKey(key);
    else setMove({key,direction:Math.sign(step)});
  };
  function renderSlide(index:number) {
    const slide = slides[index];
    const imageAuthor = slide.author ?? slide.fallbackAuthor;
    const content = <><img src={slide.image} alt={`${name} · ${index + 1}/${slides.length}`} loading={detail ? "eager" : "lazy"} />
      {detail ? <div className="photo-blur" aria-hidden="true"><span /><span /><span /><span /></div> : <span className="image-overlay" />}
      {slide.image && imageAuthor && <div className="food-photo-author">
        {imageAuthor.avatarUrl ? <img src={imageAuthor.avatarUrl} alt="" referrerPolicy="no-referrer" /> : <span className="food-photo-avatar">{imageAuthor.displayName.slice(0, 1)}</span>}
        <strong>{imageAuthor.displayName}</strong><span aria-hidden="true">·</span><time dateTime={imageAuthor.createdAt}>{relativeDate(imageAuthor.createdAt)}</time>
      </div>}
      {slide.body && (detail ? <span className="photo-caption">“{slide.body}”</span> : <FittedFoodQuote body={slide.body} />)}</>;
    return slide.image ? (onOpen ? <button className="food-image" type="button" onClick={onOpen} aria-label={`${name} дэлгэрэнгүй`}>{content}</button> : <div className="detail-photo">{content}</div>)
        : slide.author && <OriginalReview review={slide.author} label={slide.original ? "Анхны шүүмж" : "Өндөр саналтай сэтгэгдэл"} />;
  }
  return <div className="food-gallery" role="group" aria-label={`${name} · ${slides.length} слайд`}>
    <div className="gallery-stage" data-draggable={slides.length > 1 || undefined}
      onDragStart={event => { if (slides.length > 1) event.preventDefault(); }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        dragged.current = false;
        const target = event.target as HTMLElement;
        if (move || slides.length < 2 || target.closest(".gallery-prev,.gallery-next,.save-food-button")) return;
        drag.current = {id:event.pointerId, x:event.clientX, y:event.clientY};
        target.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start || start.id !== event.pointerId) return;
        const width = event.currentTarget.clientWidth;
        setOffset(Math.max(-width,Math.min(width,event.clientX-start.x)));
      }}
      onPointerCancel={() => { drag.current = null; setOffset(0); }}
      onPointerUp={event => {
        const start = drag.current;
        if (!start || start.id !== event.pointerId) return;
        drag.current = null;
        setOffset(0);
        const dx = event.clientX - start.x;
        if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(event.clientY - start.y)) {
          dragged.current = true;
          change(dx < 0 ? 1 : -1);
        }
      }}
      onClickCapture={event => {
        if (dragged.current && event.detail > 0) {
          event.stopPropagation();
          dragged.current = false;
        }
      }}>
      <div className="gallery-track" style={{
        transform: move ? 'translateX('+(-move.direction*100)+'%)' : 'translateX('+offset+'px)',
        transition: move ? 'transform 280ms ease-out' : 'none'
      }}>
        {(slides.length > 1 ? [-1,0,1] : [0]).map(position => {
          const index = move?.direction === position ? slides.findIndex(s=>s.key===move.key) : -1;
          const i = index >= 0 ? index : (current+position+slides.length)%slides.length;
          return <div key={position} className="gallery-slide" inert={position!==0}
            style={position ? {position:"absolute",top:0,left:position*100+"%"} : undefined}>
            {renderSlide(i)}
          </div>;
        })}
      </div>
      {onToggleSave && <button className="save-food-button" type="button" aria-label={saved ? `${name} хадгалснаас хасах` : `${name} хадгалах`} aria-pressed={Boolean(saved)} disabled={saving} onClick={onToggleSave}><HeartIcon /></button>}
      {slides.length > 1 && <><button type="button" className="gallery-prev" aria-label="Өмнөх слайд" onClick={() => change(-1)}>‹</button><button type="button" className="gallery-next" aria-label="Дараах слайд" onClick={() => change(1)}>›</button></>}
    </div>
    {slides.length > 1 && <div className="gallery-dots" aria-label="Слайд сонгох">{slides.map((item, i) => <button key={item.key} type="button" aria-label={`${i + 1}-р слайд`} aria-pressed={i === current} onClick={() => change(i-current)}><span /></button>)}</div>}
  </div>;
}

function OriginalReview({ review, label = "Анхны шүүмж" }: { review: NonNullable<Food["originalReview"]>; label?: string }) {
  return <section className="original-review" aria-label={label}>
    <div className="original-review-person">
      {review.avatarUrl ? <img src={review.avatarUrl} alt="" referrerPolicy="no-referrer" /> : <span className="review-avatar">{review.displayName.slice(0, 1)}</span>}
      <div className="original-review-byline"><strong>{review.displayName}</strong><span aria-hidden="true">·</span><time dateTime={review.createdAt}>{relativeDate(review.createdAt)}</time></div>
    </div>
    {review.body.trim() && <blockquote>“{review.body}”</blockquote>}
  </section>;
}

function FoodCard({ food, location, onOpen, onReaction, onShare, selected, busy, saved, saving, onToggleSave, showReactions = true }: { selected?: "up" | "down"; busy?: boolean; food: Food; location: UserLocation | null; onOpen: () => void; onReaction?: (reaction: "up" | "down") => void; onShare?: () => void; saved?: boolean; saving?: boolean; onToggleSave: () => void; showReactions?: boolean }) {
  return <article className="food-card">
    <div className="food-card-copy"><h3 className="food-card-title"><button className="food-title-link" onClick={onOpen}>{food.restaurant.replace(" · Жишээ мэдээлэл", "")} - {food.name}</button></h3><p className="food-price-line">{money(food.priceMin, food.priceMax)}</p></div>
    <FoodGallery slides={foodGallerySlides(food)} name={food.name} onOpen={onOpen} saved={saved} saving={saving} onToggleSave={onToggleSave} />
    <div className="food-card-copy food-card-footer">
      <a className="food-card-meta location-link" href={foodMapsUrl(food)} target="_blank" rel="noopener noreferrer" aria-label={`${food.address || food.city || food.restaurant} — Google Maps дээр харах`}>
        <FoodIcon name="location" />
        <div className="food-card-location-text">
          <span>{walkingLabel(food, location)}</span>
          <strong>{food.address && food.address !== "Хаяг баталгаажаагүй" ? food.address : food.city}</strong>
        </div>
      </a>
      {showReactions && <div className="food-card-reactions"><button aria-label="Дээш үнэлэх" aria-pressed={selected === "up"} disabled={busy} onClick={() => onReaction?.("up")}><FoodIcon name="upvote" /> {food.upvotes ?? 0}</button><button aria-label="Доош үнэлэх" aria-pressed={selected === "down"} disabled={busy} onClick={() => onReaction?.("down")}><FoodIcon name="downvote" /> {food.downvotes ?? 0}</button><button onClick={onOpen}><FoodIcon name="comment" /> {food.commentCount ?? 0}</button><span className="reaction-spacer" /><button onClick={onShare} aria-label="Хуваалцах" title="Холбоос хуулсан болон хуваалцах үйлдлийн тоо"><FoodIcon name="share" /> {food.demo ? 0 : food.shareCount ?? "—"}</button></div>}
    </div>
  </article>;
}

function relativeDate(value: string) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86400000));
  if (days === 0) return "Өнөөдөр";
  if (days === 1) return "1 өдрийн өмнө";
  return `${days} өдрийн өмнө`;
}

type ThreadActions = (key: string, initialUp?: number, initialDown?: number) => ReactNode;

function DiscussionActions({ up, down, onVote, onReply, selected, busy }: {
  up: number; down: number; onVote: (direction: "up" | "down") => void; onReply: () => void;
  selected?: "up" | "down"; busy?: boolean;
}) {
  return <div className="review-actions">
    <button type="button" disabled={busy} aria-label={`Дээш үнэлэх · ${up}`} aria-pressed={selected === "up"} onClick={() => onVote("up")}><FoodIcon name="upvote" /> {up}</button>
    <button type="button" disabled={busy} aria-label={`Доош үнэлэх · ${down}`} aria-pressed={selected === "down"} onClick={() => onVote("down")}><FoodIcon name="downvote" /> {down}</button>
    <button type="button" onClick={onReply}><FoodIcon name="comment" /> Хариулах</button>
  </div>;
}

function ReviewerAvatar({ name, url }: { name: string; url?: string | null }) {
  return url ? <img src={url} alt="" referrerPolicy="no-referrer" /> : <span className="review-avatar">{name.slice(0, 1)}</span>;
}

function ReviewCard({ review, onReact, onReply, thread, selected, busy }: { selected?: "up" | "down"; busy?: boolean; review: Review; onReact: (review: Review, reaction: "up" | "down") => void; onReply: () => void; thread: ThreadActions }) {
  return <article className="review-card">
    <div className="review-person"><ReviewerAvatar name={review.displayName} url={review.avatarUrl} /><strong>{review.displayName}</strong><time>{relativeDate(review.createdAt)}</time></div>
    {review.label && <span className="review-tag">{review.label}</span>}
    {review.body && <p>{review.body}</p>}
    {uniqueImages([review.imageUrl, ...(review.imageUrls ?? [])]).map(url => <img key={url} className="review-photo" src={url} alt="Хэрэглэгчийн оруулсан хоолны зураг" loading="lazy" />)}
    {review.id.startsWith("sample-") ? thread("review:" + review.id, review.upvotes, review.downvotes) :
      <DiscussionActions selected={selected} busy={busy} up={review.upvotes} down={review.downvotes} onVote={(direction) => onReact(review, direction)} onReply={onReply} />}
    {Boolean(review.replies?.length) && <div className="review-replies">{review.replies?.map((reply) =>
      <div className="review-reply" key={reply.id}>
        <div className="review-person"><ReviewerAvatar name={reply.displayName} url={reply.avatarUrl} /><strong>{reply.displayName}</strong><time>{relativeDate(reply.createdAt)}</time></div>
        <p>{reply.body}</p>{thread("reply:" + reply.id)}
      </div>)}</div>}
  </article>;
}

function NewTagButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="new-tag-button" onClick={onClick}>
      <span className="new-tag-icon" aria-hidden="true">+</span>
      Шинэ шошго
    </button>
  );
}

function RequiredMark() { return <span className="required-mark" aria-hidden="true"> *</span>; }

function Field({ label, children, error, errorId, required }: { label: string; children: ReactNode; error?: string; errorId?: string; required?: boolean }) { return <label className="field-block"><span>{label}{required && <RequiredMark />}</span>{children}{error && <span className="field-error" id={errorId} role="alert">{error}</span>}</label>; }

function FoodComments({ refreshKey, foodId, userId, onLogin, onVotesChanged, reviewThreadKeys, children }: {
  refreshKey: number; children: (thread: ThreadActions) => ReactNode; onVotesChanged: () => void; reviewThreadKeys: string[];
  foodId: string; userId?: string; onLogin: () => Promise<void>;
}) {
  const draftKey = `oroi:comment:${foodId}`;
  const [body, setBody] = useState(() => sessionStorage.getItem(draftKey) ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [comments, setComments] = useState<FoodComment[]>([]);
  const [commentPage,setCommentPage]=useState({hasMore:false,nextOffset:0,loading:false,error:false});
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let current = true;
    setCommentPage({hasMore:false,nextOffset:0,loading:true,error:false});
    loadFoodComments(foodId).then((page) => {
      if (current) {setComments(page.items);setCommentPage({hasMore:page.hasMore,nextOffset:page.nextOffset,loading:false,error:false});}
    }).catch(() => { if (current) setCommentPage({hasMore:false,nextOffset:0,loading:false,error:true}); });
    return () => { current = false; };
  }, [foodId, refreshKey]);

  async function loadMoreComments() {
    if(commentPage.loading)return;
    setCommentPage(current=>({...current,loading:true,error:false}));
    try {const page=await loadFoodComments(foodId,commentPage.nextOffset);setComments(current=>[...current,...page.items.filter(item=>!current.some(old=>old.id===item.id))]);setCommentPage({hasMore:page.hasMore,nextOffset:page.nextOffset,loading:false,error:false});}
    catch {setCommentPage(current=>({...current,loading:false,error:true}));}
  }
  const [votes, setVotes] = useState<DiscussionVoteCount[]>([]);
  const threadKeys=JSON.stringify([...new Set([...comments.map(comment=>"comment:"+comment.id),...reviewThreadKeys])].sort());
  const replyKey = draftKey + ":reply";
  const [parent, setParent] = useState<string | null>(() => sessionStorage.getItem(replyKey));
  const [reply, setReply] = useState(() => sessionStorage.getItem(replyKey + ":body") ?? "");
  const [threadBusy, setThreadBusy] = useState(false);
  const [threadError, setThreadError] = useState("");
  useEffect(() => {
    let current = true;
    loadCommentVotes(foodId,JSON.parse(threadKeys)).then((rows) => { if (current) setVotes(rows); })
      .catch(() => { if (current) setStatus("Саналын тоог ачаалж чадсангүй."); });
    return () => { current = false; };
  }, [foodId, userId, threadKeys]);

  async function vote(target: string, reaction: "up" | "down") {
    if (!userId) { await onLogin(); return; }
    if (threadBusy) return;
    setThreadBusy(true);
    try {
      const item = { target_key: target, user_id: userId, reaction };
      await saveCommentVote(foodId, item);
      setVotes(prev=>{
        const old=prev.find(v=>v.target_key===target);
        const next={target_key:target,upvotes:Math.max(0,(old?.upvotes ?? 0)-(old?.selected==="up" ? 1 : 0)+(reaction==="up" ? 1 : 0)),downvotes:Math.max(0,(old?.downvotes ?? 0)-(old?.selected==="down" ? 1 : 0)+(reaction==="down" ? 1 : 0)),selected:reaction};
        return [...prev.filter(v=>v.target_key!==target),next];
      });
      onVotesChanged();
    } catch { setStatus("Санал хадгалсангүй. Дахин оролдоно уу."); }
    finally { setThreadBusy(false); }
  }

  async function sendReply(event: FormEvent) {
    event.preventDefault();
    if (!parent || !reply.trim() || threadBusy) return;
    if (!userId) {
      sessionStorage.setItem(replyKey, parent); sessionStorage.setItem(replyKey + ":body", reply);
      await onLogin(); return;
    }
    setThreadBusy(true);
    try {
      const item = await postFoodComment(foodId, userId, reply, null, parent);
      setComments((prev) => [item, ...prev]);
      setParent(null); setReply(""); setThreadError(""); onVotesChanged();
      sessionStorage.removeItem(replyKey); sessionStorage.removeItem(replyKey + ":body");
    } catch { setThreadError("Хариу хадгалсангүй. Дахин оролдоно уу."); }
    finally { setThreadBusy(false); }
  }

  function thread(target: string, up = 0, down = 0): ReactNode {
    const reactions = votes.find((v) => v.target_key === target);
    const replies = comments.filter((c) => c.parent === target);
    const author = comments.find(c=>"comment:"+c.id===target)?.name;
    return <>
      <DiscussionActions up={up + Number(reactions?.upvotes ?? 0)}
        down={down + Number(reactions?.downvotes ?? 0)}
        selected={reactions?.selected ?? undefined}
        busy={threadBusy} onVote={(direction) => void vote(target, direction)}
        onReply={() => { setParent(parent === target ? null : target); setReply(""); setThreadError(""); }} />
      {parent === target && <form className="inline-form" onSubmit={sendReply}>
        <button type="button" aria-label="Хариу болиулах" onClick={()=>{setParent(null);setReply("");sessionStorage.removeItem(replyKey);sessionStorage.removeItem(replyKey+":body")}}><img src={crossIcon} alt=""/></button>
        <textarea id="thread-reply" aria-label="Хариу бичих" rows={1} autoFocus required maxLength={500} placeholder={author?author+"-т хариулах":"Хариу бичих"} value={reply} onChange={(e) => setReply(e.target.value)} />
        <button className="primary-button" disabled={threadBusy || !reply.trim()}><img src={postIcon} alt="Хариу илгээх"/></button>
        {threadError && <p role="status">{threadError}</p>}
      </form>}
      {replies.length > 0 && <div className="review-replies">{replies.map((item) =>
        <div className="review-reply" key={item.id}>
          <div className="review-person"><ReviewerAvatar name={item.name} url={item.avatarUrl} /><strong>{item.name}</strong><time>{relativeDate(item.createdAt)}</time></div>
          <p>{item.body}</p>{thread("comment:" + item.id)}
        </div>)}</div>}
    </>;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !body.trim()) return;
    setBusy(true);
    setStatus("");
    try {
      if (!userId) {
        sessionStorage.setItem(draftKey, body);
        await onLogin();
        return;
      }
      const saved = await postFoodComment(foodId, userId, body, file);
      setComments((items) => [saved, ...items.filter((item) => item.id !== saved.id)]);
      setCommentPage(current=>({...current,nextOffset:current.nextOffset+1}));
      sessionStorage.removeItem(draftKey);
      setBody(""); setFile(null);
      if (photoInput.current) photoInput.current.value = "";
      setStatus("Сэтгэгдэл нийтлэгдлээ."); onVotesChanged();
    } catch {
      setStatus("Сэтгэгдэл нийтэлж чадсангүй. Дахин оролдоно уу.");
    } finally { setBusy(false); }
  }

  return <>
    {comments.length > 0 && <div className="review-list">{comments.filter((c) => !c.parent).map((comment) =>
      <article className="review-card" key={comment.id}>
        <div className="review-person"><ReviewerAvatar name={comment.name} url={comment.avatarUrl} /><strong>{comment.name}</strong><time dateTime={comment.createdAt}>{relativeDate(comment.createdAt)}</time></div>
        <p>{comment.body}</p>
        {comment.image && <img className="review-photo" src={comment.image} alt="Сэтгэгдэлд хавсаргасан зураг" />}
        {thread("comment:" + comment.id)}
      </article>)}</div>}
    {commentPage.loading && !commentPage.hasMore && <Loader small label="Сэтгэгдлүүдийг ачаалж байна…" />}
    {commentPage.error && <p role="alert">Сэтгэгдлүүдийг ачаалж чадсангүй.</p>}
    {(commentPage.hasMore || commentPage.error) && <button className="secondary-button" type="button" disabled={commentPage.loading} onClick={()=>void loadMoreComments()}>{commentPage.loading ? <Loader small /> : commentPage.error ? "Дахин оролдох" : "Бусад сэтгэгдлийг үзэх"}</button>}
    {children(thread)}
    <form className="food-comment-form" onSubmit={submit}>
      <div className="comment-box">
        <textarea aria-label="Сэтгэгдэл бичих" placeholder="Сэтгэгдлээ бичээрэй…" rows={1} maxLength={500}
          value={body} required disabled={busy} onChange={(e) => setBody(e.target.value)} />
        <label className="photo-upload">
          <input aria-label="Зураг оруулах" ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
            onClick={(event) => {
              if (!userId) { event.preventDefault(); sessionStorage.setItem(draftKey, body); void onLogin(); }
            }}
            onChange={(event) => {
              const next = event.target.files?.[0] ?? null;
              if (next && (next.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(next.type))) {
                event.target.value = ""; setFile(null); setStatus("5 МБ хүртэлх JPG, PNG эсвэл WebP зураг сонгоно уу."); return;
              }
              setFile(next); setStatus("");
            }} />
          <span><Icon name="image" />{file?.name}</span>
        </label>
        {file && <button className="text-action" type="button" disabled={busy} onClick={() => {
          setFile(null); if (photoInput.current) photoInput.current.value = "";
        }}>Зураг хасах</button>}
      </div>
      <button aria-label="Сэтгэгдэл нийтлэх" className="primary-button" disabled={busy || !body.trim()}>{busy ? "…" : <img src={postIcon} alt=""/>}</button>
      {status && <p role="status">{status}</p>}
    </form>

  </>;
}


function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  useEffect(()=>{
    const escape=(event: KeyboardEvent)=>{if(event.key==="Escape"&&!event.defaultPrevented) onClose()};
    document.addEventListener("keydown",escape);
    return ()=>document.removeEventListener("keydown",escape);
  },[onClose]);
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-sheet" role="dialog" aria-modal="true" aria-label={title}><div className="modal-handle" /><div className="modal-title-row"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Хаах">×</button></div>{children}</section></div>; }

const foodIcons = {
  comment: commentIcon,
  share: shareIcon,
  location: locationIcon,
};

const votePaths = {
  upvote: "M7.4359 10.513H4.50934C4.06156 10.513 3.82886 9.97934 4.13355 9.65121L9.62421 3.73819C9.8271 3.5197 10.1729 3.5197 10.3758 3.73819L15.8665 9.65121C16.1711 9.97934 15.9384 10.513 15.4907 10.513H12.5641V14.1023C12.5641 15.5184 11.4161 16.6664 10 16.6664C8.58389 16.6664 7.4359 15.5184 7.4359 14.1023V10.513Z",
  downvote: "M12.5641 9.48702L15.4907 9.48702C15.9384 9.48702 16.1711 10.0207 15.8664 10.3488L10.3758 16.2618C10.1729 16.4803 9.82709 16.4803 9.62421 16.2618L4.13355 10.3488C3.82886 10.0207 4.06156 9.48701 4.50934 9.48701L7.4359 9.48702L7.4359 5.89768C7.4359 4.48156 8.58388 3.33358 10 3.33358C11.4161 3.33358 12.5641 4.48156 12.5641 5.89768L12.5641 9.48702Z",
};

function FoodIcon({ name }: { name: keyof typeof foodIcons | keyof typeof votePaths }) {
  if (name === "upvote" || name === "downvote") return <svg className="food-icon vote-icon" width={20} height={20} viewBox="0 0 20 20" aria-hidden="true"><path d={votePaths[name]} fill="none" stroke="currentColor" strokeWidth={1.25} /></svg>;
  const size = name === "location" ? 28 : 20;
  return <img className="food-icon" src={foodIcons[name]} alt="" width={size} height={size} />;
}

function Icon({ name }: { name: string }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<string, ReactNode> = {
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    history: <path d="M3 4v5h5m-5 0a9 9 0 1 1 1 9m8-11v5l3 2" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    comment: <path d="M4 5h16v12H9l-5 4V5Z" />,
    plus: <path d="M12 5v14M5 12h14" />,
    signOut: <path d="M10 5H5v14h5m0-7h10m-4-4 4 4-4 4" />,
    chevron: <path d="m8 10 4 4 4-4" />, arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>, arrowLeft: <><path d="M19 12H5" /><path d="m11 18-6-6 6-6" /></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" /></>,
    heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />,
    star: <path d="m12 3 2.7 5.6 6.2.9-4.5 4.4 1.1 6.2-5.5-2.9-5.5 2.9 1.1-6.2L3.1 9.5l6.2-.9L12 3Z" />,
    user: <><circle cx="12" cy="8" r="3" /><path d="M5 20a7 7 0 0 1 14 0" /></>, lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>, image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9" r="1.5" /><path d="m21 15-5-5L5 20" /></>, check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></>,
  };
  return <svg {...common}>{paths[name] ?? paths.spark}</svg>;
}
