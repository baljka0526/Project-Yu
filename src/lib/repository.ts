import { uniqueImages, validateReviewImages } from "./review-images";
import { optimizeUploadImage } from "./optimize-image";
import type { Food, Review } from "../types";
import { demoFoods, ratingLabels } from "../data/demo";
import { discoveryFoods, walkingMinutes } from "./discovery";
import { publishWithImages } from "./publication";
import type { PublicationInput } from "./publication";
import { isSupabaseConfigured, supabase } from "./supabase";

export type FoodTag = { id: string; foodId: string; name: string; emoji: string; votes: number; voted: boolean };

function mapFood(row: any): Food {
  return {
    id: row.id,
    name: row.name,
    restaurantId: row.restaurant_id,
    restaurant: row.restaurants?.name ?? "Хоолны газар",
    category: row.category ?? "Бусад",
    priceMin: Number(row.price_min ?? 0),
    priceMax: Number(row.price_max ?? row.price_min ?? 0),
    photo: row.image_url ?? "",
    quote: row.quote ?? "",
    address: row.address_description || row.restaurants?.address || "",
    city: row.restaurants?.city ?? "",
    latitude: row.restaurants?.latitude == null ? null : Number(row.restaurants.latitude),
    longitude: row.restaurants?.longitude == null ? null : Number(row.restaurants.longitude),
    createdAt: row.created_at,
  };
}

export type FoodSocialStats = { voterCount: number; shareCount: number };
export async function loadFoodSocialStats(ids: string[]): Promise<Record<string, FoodSocialStats>> {
  const realIds = ids.filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
  if (!supabase || !realIds.length) return {};
  const { data, error } = await supabase.rpc("get_food_social_stats", { p_food_ids: realIds });
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((row: any) => [row.food_id, { voterCount: Number(row.voter_count), shareCount: Number(row.share_count) }]));
}
export async function recordFoodShare(foodId: string, eventId: string, channel: string): Promise<number | null> {
  if (!supabase || foodId.startsWith("sample-")) return null;
  const { data, error } = await supabase.rpc("record_food_share", { p_food_id: foodId, p_event_id: eventId, p_channel: channel });
  if (error) throw error;
  return Number(data);
}

const demoEnabled = import.meta.env.DEV && !isSupabaseConfigured;
export type FoodPageOptions = { offset?: number; limit?: number; tab?: "all" | "nearby" | "budget"; latitude?: number; longitude?: number; query?: string; maxPrice?: number | null; maxMinutes?: number | null; city?: string; allowFallback?: boolean };
export type FoodPage = { items: Food[]; hasMore: boolean; nextOffset: number; showingRecommendations: boolean };
function mapCard(row: any): Food {
  return { ...mapFood(row), upvotes: Number(row.upvotes), downvotes: Number(row.downvotes),
    commentCount: Number(row.comment_count), shareCount: Number(row.share_count), tagVoterCount: Number(row.voter_count),
    photos: uniqueImages([row.image_url, ...(row.original_review?.images ?? [])]),
    originalReview: row.original_review ?? undefined, featuredReviews: row.featured_reviews ?? [] };
}
export async function loadFoodPage(options: FoodPageOptions = {}): Promise<FoodPage> {
  const offset = options.offset ?? 0; const limit = options.limit ?? 24;
  if (demoEnabled) {
    const location = options.latitude == null || options.longitude == null ? null : { label: "", latitude: options.latitude, longitude: options.longitude };
    const query = options.query?.trim().toLowerCase();
    const candidates = demoFoods.filter(food => (!query || `${food.name} ${food.restaurant} ${food.category} ${food.city}`.toLowerCase().includes(query))
      && (options.maxPrice == null || food.priceMin <= options.maxPrice)
      && (options.maxMinutes == null || (walkingMinutes(food, location) ?? 0) <= options.maxMinutes));
    let matches = discoveryFoods(candidates, options.tab ?? "all", location);
    const fallback = Boolean(options.allowFallback && !matches.length);
    if (fallback) matches = [...demoFoods].sort((a,b) => (b.upvotes ?? 0)-(a.upvotes ?? 0));
    return { items: matches.slice(offset,offset+limit), hasMore: offset+limit<matches.length, nextOffset: offset+Math.min(limit,Math.max(0,matches.length-offset)), showingRecommendations: fallback };
  }
  if (!supabase) throw new Error("Сайттай холбогдож чадсангүй. Дахин оролдоно уу.");
  const { data, error } = await supabase.rpc("get_food_feed", { p_offset: offset,p_limit: limit,p_tab: options.tab ?? "all",p_lat: options.latitude ?? null,p_lng: options.longitude ?? null,p_query: options.query ?? "",p_max_price: options.maxPrice ?? null,p_max_minutes: options.maxMinutes ?? null,p_city: options.city ?? "",p_allow_fallback: options.allowFallback ?? false });
  if (error || !data) throw error ?? new Error("Хоолны жагсаалт ирсэнгүй.");
  return { items: data.items.map(mapCard),hasMore: data.hasMore,nextOffset: data.nextOffset,showingRecommendations: data.showingRecommendations };
}
export async function loadFoodCards(ids: string[]): Promise<Food[]> {
  if (demoEnabled) return demoFoods.filter(food => ids.includes(food.id));
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  const result: Food[] = [];
  const unique = [...new Set(ids.filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)))];
  for (let index=0; index<unique.length; index+=50) {
    const { data,error } = await supabase.rpc("get_food_cards",{p_food_ids:unique.slice(index,index+50)});
    if (error) throw error;
    result.push(...(data ?? []).map(mapCard));
  }
  return result;
}

export async function loadSavedFoodIds(userId: string): Promise<string[]> {
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  const ids: string[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from("saved_foods").select("food_id").eq("user_id", userId)
      .order("created_at", { ascending: false }).range(offset, offset + 499);
    if (error) throw error;
    ids.push(...(data ?? []).map(row => row.food_id));
    if ((data ?? []).length < 500) break;
  }
  return ids;
}

export async function setFoodSaved(foodId: string, userId: string, saved: boolean): Promise<void> {
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  const request = saved
    ? supabase.from("saved_foods").upsert({ food_id: foodId, user_id: userId }, { onConflict: "user_id,food_id" })
    : supabase.from("saved_foods").delete().eq("food_id", foodId).eq("user_id", userId);
  const { error } = await request;
  if (error) throw error;
}

export async function loadTags(foodId: string, userId?: string): Promise<FoodTag[]> {
  if (demoEnabled || foodId.startsWith("sample-")) return [];
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  void userId;
  const { data,error } = await supabase.rpc("get_food_tags",{p_food_id:foodId});
  if (error) throw error;
  return data ?? [];
}

export type TagSuggestion = { name: string; emoji: string; uses: number };
export async function searchTagSuggestions(prefix: string): Promise<TagSuggestion[]> {
  if (!prefix.trim()) return [];
  if (!supabase) {
    if (!demoEnabled) throw new Error("Холболт тохируулагдаагүй байна.");
    return ratingLabels.map((name, index) => ({ name, emoji: ["🍗", "😍", "😬"][index], uses: 1 }))
      .filter(tag => tag.name.toLocaleLowerCase().startsWith(prefix.trim().toLocaleLowerCase()));
  }
  const { data, error } = await supabase.rpc("search_tag_suggestions", { p_prefix: prefix.trim() });
  if (error) throw error;
  return data ?? [];
}

export type DiscoverySuggestion = { kind: "food" | "restaurant"; label: string };
export async function searchDiscoverySuggestions(prefix: string): Promise<DiscoverySuggestion[]> {
  if (!prefix.trim()) return [];
  if (demoEnabled) {
    const term = prefix.trim().toLocaleLowerCase();
    const foods = demoFoods.filter(food => food.name.toLocaleLowerCase().startsWith(term))
      .map(food => ({ kind: "food" as const, label: food.name }));
    const restaurants = demoFoods.filter(food => food.restaurant.toLocaleLowerCase().startsWith(term))
      .map(food => ({ kind: "restaurant" as const, label: food.restaurant }));
    return [...new Map([...foods, ...restaurants].map(item => [`${item.kind}:${item.label.toLocaleLowerCase()}`, item])).values()].slice(0, 8);
  }
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  const { data, error } = await supabase.rpc("search_discovery_suggestions", { p_prefix: prefix.trim() });
  if (error) throw error;
  return data ?? [];
}

export async function loadReviews(foodId: string): Promise<Review[]> {
  if (demoEnabled && foodId === "sample-chicken") {
    const createdAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const body = "Тахиа нь халуун, шаржигнуур байсан. Өег багц ганцаараа идэхэд яг таарлаа.";
    return [{
      id: "sample-review-kfc", foodId, userId: "sample-user", displayName: "Шүүмжлэгч #1234", label: "", body,
      createdAt, upvotes: 150, downvotes: 250,
      replies: [{ id: "sample-reply-kfc", userId: "sample-user", displayName: "Шүүмжлэгч #1234", body, createdAt }],
    }];
  }
  if (demoEnabled || foodId.startsWith("sample-")) return [];
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  const {data,error} = await supabase.rpc("get_food_reviews",{p_food_id:foodId});
  if (error) throw error;
  return data ?? [];
}

export async function castTagVote(tagId: string, userId: string) {
  if (!supabase) return { error: new Error("Холболт тохируулагдаагүй байна.") };
  return supabase.from("tag_votes").insert({ tag_id: tagId, user_id: userId });
}

export async function removeTagVote(tagId: string, userId: string) {
  if (!supabase) return { error: new Error("Холболт тохируулагдаагүй байна.") };
  return supabase.from("tag_votes").delete().eq("tag_id", tagId).eq("user_id", userId);
}

export async function createFoodTag(foodId: string, name: string, emoji: string, userId: string) {
  if (!supabase) return { error: new Error("Холболт тохируулагдаагүй байна.") };
  const { data, error } = await supabase.from("food_tags").insert({ food_id: foodId, name: name.trim(), emoji, created_by: userId }).select("id").single();
  if (error || !data) return { error };
  const vote = await castTagVote(data.id, userId);
  return { error: vote.error };
}

const pendingPublications = new Map<string, any>();
function rememberPublication(key: string, value?: any) {
  if (value) pendingPublications.set(key,value); else pendingPublications.delete(key);
  try { sessionStorage.setItem("oroi:publication-attempts",JSON.stringify([...pendingPublications])); } catch { /* In-memory retry remains available. */ }
}
try { for (const [key,value] of JSON.parse(sessionStorage.getItem("oroi:publication-attempts") ?? "[]")) pendingPublications.set(key,value); } catch { /* Ignore damaged retry metadata. */ }
export async function publishReview(input: PublicationInput, files: File[], userId: string, onProgress: (text: string) => void): Promise<string> {
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  const client = supabase;
  const invalid = validateReviewImages(files);
  if (invalid) throw new Error(invalid);
  const optimized: File[] = [];
  for (const file of files) {
    onProgress(`Зургийг бэлтгэж байна… ${optimized.length + 1}/${files.length}`);
    optimized.push(await optimizeUploadImage(file));
  }
  return publishWithImages(input,optimized,userId,{
    createId:()=>crypto.randomUUID(),read:key=>pendingPublications.get(key),write:rememberPublication,
    upload:async(file,path)=>{
      const {error} = await client.storage.from("review-images").upload(path,file,{upsert:false,contentType:file.type});
      if (error && String((error as any).statusCode)!=="409" && !error.message.includes("already exists")) throw error;
      return {path,url:client.storage.from("review-images").getPublicUrl(path).data.publicUrl};
    },
    cleanup:async paths=>{const {error}=await client.storage.from("review-images").remove(paths);if(error)throw error;},
    publish:async(draft,requestId,urls)=>{
      const {data,error}=await client.rpc("publish_food_review_at_location",{p_request_id:requestId,p_food_name:draft.foodName,p_restaurant_name:draft.restaurant,p_address:draft.address,p_latitude:draft.latitude ?? null,p_longitude:draft.longitude ?? null,p_price:draft.price,p_body:draft.body,p_image_urls:urls,p_food_id:draft.foodId ?? null,p_restaurant_id:draft.restaurantId ?? null});
      if(error)throw error;if(!data)throw new Error("Хадгалсан хариу ирсэнгүй.");return data;
    },
  },onProgress);
}

export async function voteOnReview(reviewId: string, userId: string, reaction: "up" | "down") {
  if (!supabase) return { error: new Error("Холболт тохируулаагүй байна.") };
  return supabase.from("review_reactions").upsert({ review_id: reviewId, user_id: userId, reaction }, { onConflict: "review_id,user_id" });
}

export async function voteOnFood(foodId: string, userId: string, reaction: "up" | "down") {
  if (!supabase) return { error: new Error("Холболт тохируулагдаагүй байна.") };
  return supabase.from("food_reactions").upsert({ food_id: foodId, user_id: userId, reaction }, { onConflict: "food_id,user_id" });
}

export async function loadOwnReactions(userId: string): Promise<{ food: Record<string, "up" | "down">; review: Record<string, "up" | "down"> }> {
  if (!supabase) return { food: {}, review: {} };
  const [foods, reviews] = await Promise.all([
    supabase.from("food_reactions").select("food_id,reaction").eq("user_id", userId),
    supabase.from("review_reactions").select("review_id,reaction").eq("user_id", userId),
  ]);
  if (foods.error) throw foods.error;
  if (reviews.error) throw reviews.error;
  return {
    food: Object.fromEntries((foods.data ?? []).map(row => [row.food_id, row.reaction])),
    review: Object.fromEntries((reviews.data ?? []).map(row => [row.review_id, row.reaction])),
  };
}

export async function uploadReviewImage(file: File, userId: string) {
  if (!supabase) return { url: null, error: new Error("Холболт тохируулаагүй байна.") };
  const invalid = validateReviewImages([file]);
  if (invalid) return { url: null, error: new Error(invalid) };
  try { file = await optimizeUploadImage(file); }
  catch (error) { return { url: null, error: error instanceof Error ? error : new Error("Зургийг боловсруулж чадсангүй.") }; }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
  const path = `${userId}/${crypto.randomUUID()}-${safeName}`;
  const { error } = await supabase.storage.from("review-images").upload(path, file, { upsert: false, contentType: file.type });
  if (error) return { url: null, error };
  const { data } = supabase.storage.from("review-images").getPublicUrl(path);
  return { url: data.publicUrl, path, error: null };
}

export async function addReviewReply(reviewId: string, userId: string, body: string) {
  if (!supabase) return { error: new Error("Холболт тохируулаагүй байна.") };
  return supabase.from("review_replies").insert({ review_id: reviewId, user_id: userId, body: body.trim() });
}

export type RestaurantSuggestion = { id: string; name: string; address: string; city: string; latitude?: number | null; longitude?: number | null };
const literalLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");
export async function restaurantMenu(restaurantId: string): Promise<Food[]> {
  if (demoEnabled) return demoFoods.filter(food => food.restaurantId === restaurantId);
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  const ids: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await supabase.from("foods").select("id")
      .eq("restaurant_id", restaurantId).eq("active", true)
      .order("created_at", { ascending: false }).order("id").range(offset, offset + 99);
    if (error) throw error;
    ids.push(...data.map(row => row.id));
    if (data.length < 100) break;
  }
  return loadFoodCards(ids);
}

export async function searchRestaurants(prefix: string): Promise<RestaurantSuggestion[]> {
  if (!prefix.trim()) return [];
  if (demoEnabled) {
    const places = demoFoods.filter(food => food.restaurant.toLowerCase().startsWith(prefix.trim().toLowerCase()))
      .map(({ restaurantId:id, restaurant:name, address, city }) => ({ id, name, address, city }));
    return [...new Map(places.map(place => [place.id, place])).values()];
  }
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  const { data, error } = await supabase.from("restaurants").select("id,name,address,city,latitude,longitude")
    .ilike("name", `${literalLike(prefix.trim())}%`).order("name").limit(8);
  if (error) throw error;
  return data ?? [];
}

export async function ensureFoodForReview(input: { name: string; restaurant: string; address: string; restaurantId?: string; price?: number; imageUrl?: string | null }) {
  if (!supabase) return { foodId: "", restaurantId: "", error: new Error("Supabase тохируулаагүй байна.") };

  const lookup = supabase.from("restaurants").select("id");
  const { data: knownRestaurant, error: restaurantLookupError } = await (input.restaurantId
    ? lookup.eq("id", input.restaurantId)
    : lookup.ilike("name", literalLike(input.restaurant.trim()))).limit(1).maybeSingle();
  if (restaurantLookupError) return { foodId: "", restaurantId: "", error: restaurantLookupError };

  let restaurantId = knownRestaurant?.id as string | undefined;
  if (!restaurantId) {
    const { data, error } = await supabase.from("restaurants").insert({ name: input.restaurant.trim(), address: input.address.trim(), city: "" }).select("id").single();
    if (error || !data) return { foodId: "", restaurantId: "", error };
    restaurantId = data.id;
  }

  const { data: knownFood, error: foodLookupError } = await supabase
    .from("foods").select("id").eq("restaurant_id", restaurantId).ilike("name", literalLike(input.name.trim())).limit(1).maybeSingle();
  if (foodLookupError) return { foodId: "", restaurantId: restaurantId ?? "", error: foodLookupError };
  if (knownFood?.id) return { foodId: knownFood.id as string, restaurantId: restaurantId ?? "", error: null };

  const { data, error } = await supabase.from("foods").insert({
    restaurant_id: restaurantId,
    name: input.name.trim(),
    category: "Бусад",
    price_min: input.price ?? 0,
    price_max: input.price ?? 0,
    image_url: input.imageUrl ?? "",
    quote: "",
  }).select("id").single();
  return { foodId: (data?.id as string | undefined) ?? "", restaurantId: restaurantId ?? "", error };
}


function commentFoodColumn(foodId: string) {
  return foodId.startsWith("sample-") ? "sample_key" : "food_id";
}

const commentFields = "id, parent_key, body, image_url, created_at, profiles!inner(display_name,avatar_url)";
export type FoodComment = { id: string; parent: string | null; body: string; image: string | null; name: string; avatarUrl?: string | null; createdAt: string };
export type CommentPage = { items: FoodComment[];hasMore:boolean;nextOffset:number };
export async function loadFoodComments(foodId: string,offset=0): Promise<CommentPage> {
  if (!supabase) return {items:[],hasMore:false,nextOffset:0};
  const {data,error}=await supabase.rpc("get_comment_page",{p_food_key:foodId,p_offset:offset,p_limit:20});
  if(error)throw error;return data;
}

function mapComment(row: any) {
  return { id: String(row.id), parent: row.parent_key as string | null, body: String(row.body), image: row.image_url as string | null,
    name: String(row.profiles?.display_name || "Хэрэглэгч"), avatarUrl: row.profiles?.avatar_url ?? null, createdAt: String(row.created_at) };
}

export async function postFoodComment(foodId: string, userId: string, body: string, file: File | null, parent: string | null = null) {
  if (!supabase) throw new Error("Supabase тохируулаагүй байна.");
  const upload = file ? await uploadReviewImage(file, userId) : null;
  if (upload?.error) throw upload.error;
  const { data, error } = await supabase.from("food_comments").insert({
    [commentFoodColumn(foodId)]: foodId, parent_key: parent, user_id: userId, body: body.trim(), image_url: upload?.url ?? null,
  }).select(commentFields).single();
  if (error) {
    if (upload?.path) await supabase.storage.from("review-images").remove([upload.path]);
    throw error;
  }
  return mapComment(data);
}

export type CommentVote = { target_key: string; user_id: string; reaction: "up" | "down" };

export type DiscussionVoteCount = { target_key: string; upvotes: number; downvotes: number; selected: "up" | "down" | null };
export async function loadCommentVotes(foodId: string,keys: string[]): Promise<DiscussionVoteCount[]> {
  if (!supabase || !keys.length) return [];
  const {data,error}=await supabase.rpc("get_thread_vote_counts",{p_food_key:foodId,p_target_keys:keys});
  if(error)throw error;return data ?? [];
}

export async function saveCommentVote(foodId: string, vote: CommentVote) {
  if (!supabase) throw new Error("Supabase тохируулаагүй байна.");
  const { error } = await supabase.from("comment_votes").upsert({ food_key: foodId, ...vote },
    { onConflict: "food_key,target_key,user_id" });
  if (error) throw error;
}

export async function loadMyReviews(userId: string): Promise<{ id: string; foodId: string; foodName: string; restaurant: string; body: string; imageUrl: string | null; createdAt: string; upvotes: number; downvotes: number; commentCount: number; shareCount: number | null }[]> {
  void userId;
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  const {data,error}=await supabase.rpc("get_my_review_cards");
  if(error)throw error;return data ?? [];
}

export async function deleteFoodWithReviews(reviewId: string) {
  if (!supabase) throw new Error("Supabase тохируулаагүй байна.");
  const { data, error } = await supabase.rpc("delete_food_with_reviews", { p_review_id: reviewId });
  if (error) throw error;
  if (!data) throw new Error("Хоол устсангүй.");
  return data as string;
}

export async function recordReviewShare(reviewId: string, userId: string) {
  if (!supabase) return false;
  const { error } = await supabase.from("review_shares").insert({ review_id: reviewId, user_id: userId });
  return !error;
}
