import { isFeaturedReview } from "./food-gallery";
import { uniqueImages } from "./review-images";
import type { FeaturedReview, Food, Review } from "../types";
import { demoFoods } from "../data/demo";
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
    address: row.restaurants?.address ?? "",
    city: row.restaurants?.city ?? "",
    latitude: row.restaurants?.latitude == null ? null : Number(row.restaurants.latitude),
    longitude: row.restaurants?.longitude == null ? null : Number(row.restaurants.longitude),
    createdAt: row.created_at,
  };
}

export type FoodSocialStats = { voterCount: number; shareCount: number };
export async function loadFoodSocialStats(ids: string[]): Promise<Record<string, FoodSocialStats>> {
  const realIds = ids.filter(id => !id.startsWith("sample-"));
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

export async function loadFoods(): Promise<Food[]> {
  if (!isSupabaseConfigured || !supabase) return demoFoods;
  const { data, error } = await supabase.from("foods")
    .select("*, restaurants(*), food_reactions(reaction), reviews(count), food_comments(count), original_reviews:reviews(id, body, image_url, image_urls, created_at, profiles(display_name, avatar_url), review_reactions(reaction), review_replies(id, body, created_at, profiles(display_name, avatar_url))), gallery_comments:food_comments(id, body, image_url, created_at, profiles(display_name, avatar_url))")
    .eq("active", true).eq("original_reviews.status", "published")
    .order("created_at", { ascending: true, referencedTable: "original_reviews" })
    .order("created_at", { ascending: false });
  if (error || !data) return demoFoods;
  const foodIds = data.map(row => row.id);
  const [stats, commentVotes] = await Promise.all([
    loadFoodSocialStats(foodIds).catch(() => ({} as Record<string, FoodSocialStats>)),
    foodIds.length ? supabase.from("comment_votes").select("food_key,target_key,reaction").in("food_key", foodIds) : Promise.resolve({ data: [] }),
  ]);
  const voteCounts = new Map<string, number>();
  for (const vote of commentVotes.data ?? []) {
    const key = `${vote.food_key}:${vote.target_key}:${vote.reaction}`;
    voteCounts.set(key, (voteCounts.get(key) ?? 0) + 1);
  }
  const excerpt = (row: any, id: string, upvotes: number, downvotes: number): FeaturedReview => ({
    id, body: row.body ?? "", displayName: row.profiles?.display_name || "Хэрэглэгч",
    avatarUrl: row.profiles?.avatar_url, createdAt: row.created_at,
    images: uniqueImages([row.image_url, ...(row.image_urls ?? [])]), upvotes, downvotes,
  });
  return data.map((row: any) => ({
    ...mapFood(row),
    photos: uniqueImages([row.image_url, row.original_reviews?.[0]?.image_url, ...(row.original_reviews?.[0]?.image_urls ?? [])]),
    featuredReviews: [
      ...(row.original_reviews ?? []).flatMap((review: any) => [
        excerpt(review, `review:${review.id}`, review.review_reactions?.filter((vote: any) => vote.reaction === "up").length ?? 0, review.review_reactions?.filter((vote: any) => vote.reaction === "down").length ?? 0),
        ...(review.review_replies ?? []).map((reply: any) => excerpt(reply, `reply:${reply.id}`, voteCounts.get(`${row.id}:reply:${reply.id}:up`) ?? 0, voteCounts.get(`${row.id}:reply:${reply.id}:down`) ?? 0)),
      ]),
      ...(row.gallery_comments ?? []).map((comment: any) => excerpt(comment, `comment:${comment.id}`, voteCounts.get(`${row.id}:comment:${comment.id}:up`) ?? 0, voteCounts.get(`${row.id}:comment:${comment.id}:down`) ?? 0)),
    ].filter(isFeaturedReview),
    originalReview: row.original_reviews?.[0] ? {
      id: `review:${row.original_reviews[0].id}`,
      body: row.original_reviews[0].body ?? "",
      displayName: row.original_reviews[0].profiles?.display_name || "Хэрэглэгч",
      avatarUrl: row.original_reviews[0].profiles?.avatar_url,
      createdAt: row.original_reviews[0].created_at,
    } : undefined,
    shareCount: stats[row.id]?.shareCount,
    tagVoterCount: stats[row.id]?.voterCount,
    upvotes: row.food_reactions?.filter((reaction: any) => reaction.reaction === "up").length ?? 0,
    downvotes: row.food_reactions?.filter((reaction: any) => reaction.reaction === "down").length ?? 0,
    commentCount: (row.reviews?.[0]?.count ?? 0) + (row.food_comments?.[0]?.count ?? 0),
  }));
}

export async function loadTags(foodId: string, userId?: string): Promise<FoodTag[]> {
  if (!isSupabaseConfigured || !supabase || foodId.startsWith("sample-")) return [];
  const { data, error } = await supabase.from("food_tags").select("id, food_id, name, emoji, tag_votes(user_id)").eq("food_id", foodId).order("created_at", { ascending: true });
  if (error || !data) return [];
  return data.map((row: any) => ({
    id: row.id,
    foodId: row.food_id,
    name: row.name,
    emoji: row.emoji ?? "✨",
    votes: row.tag_votes?.length ?? 0,
    voted: Boolean(userId && row.tag_votes?.some((vote: any) => vote.user_id === userId)),
  }));
}

export async function loadReviews(foodId: string): Promise<Review[]> {
  if (foodId === "sample-chicken") {
    const createdAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const body = "Тахиа нь халуун, шаржигнуур байсан. Өег багц ганцаараа идэхэд яг таарлаа.";
    return [{
      id: "sample-review-kfc", foodId, userId: "sample-user", displayName: "Шүүмжлэгч #1234", label: "", body,
      createdAt, upvotes: 150, downvotes: 250,
      replies: [{ id: "sample-reply-kfc", userId: "sample-user", displayName: "Шүүмжлэгч #1234", body, createdAt }],
    }];
  }
  if (!isSupabaseConfigured || !supabase || foodId.startsWith("sample-")) return [];
  const { data, error } = await supabase.from("reviews").select("*, profiles(display_name, avatar_url), review_reactions(reaction), review_replies(id,user_id,body,created_at,profiles(display_name))").eq("food_id", foodId).eq("status", "published").order("created_at", { ascending: false });
  if (error || !data) return [];
  return data.map((row: any) => ({
    id: row.id,
    foodId: row.food_id,
    userId: row.user_id,
    displayName: row.profiles?.display_name || "Хэрэглэгч",
    avatarUrl: row.profiles?.avatar_url,
    label: row.label ?? "",
    body: row.body ?? "",
    imageUrl: row.image_url,
    imageUrls: uniqueImages([row.image_url, ...(row.image_urls ?? [])]),
    createdAt: row.created_at,
    upvotes: row.review_reactions?.filter((reaction: any) => reaction.reaction === "up").length ?? 0,
    downvotes: row.review_reactions?.filter((reaction: any) => reaction.reaction === "down").length ?? 0,
    replies: (row.review_replies ?? []).map((reply: any) => ({ id: reply.id, userId: reply.user_id, displayName: reply.profiles?.display_name || "Хэрэглэгч", body: reply.body, createdAt: reply.created_at })),
  }));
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

export async function saveReview(input: { foodId: string; restaurantId: string; userId: string; label: string; body: string; paidPrice: number; imageUrl?: string | null; imageUrls?: string[] }) {
  if (!supabase) return { error: new Error("Холболт тохируулаагүй байна.") };
  return supabase.from("reviews").upsert({
    food_id: input.foodId,
    restaurant_id: input.restaurantId,
    user_id: input.userId,
    label: input.label,
    body: input.body.trim(),
    price_paid: input.paidPrice,
    image_url: input.imageUrls?.[0] ?? input.imageUrl ?? null,
    image_urls: input.imageUrls ?? (input.imageUrl ? [input.imageUrl] : []),
  }, { onConflict: "food_id,user_id" });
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

export type RestaurantSuggestion = { id: string; name: string; address: string; city: string };
const literalLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");
export async function searchRestaurants(prefix: string): Promise<RestaurantSuggestion[]> {
  if (!prefix.trim()) return [];
  if (!supabase) throw new Error("Холболт тохируулагдаагүй байна.");
  const { data, error } = await supabase.from("restaurants").select("id,name,address,city")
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

const commentFields = "id, parent_key, body, image_url, created_at, profiles!inner(display_name)";
export async function loadFoodComments(foodId: string) {
  if (!supabase) return [];
  const { data, error } = await supabase.from("food_comments").select(commentFields)
    .eq(commentFoodColumn(foodId), foodId).order("created_at", { ascending: false });
  if (error) throw error;
  return data.map(mapComment);
}

function mapComment(row: any) {
  return { id: String(row.id), parent: row.parent_key as string | null, body: String(row.body), image: row.image_url as string | null,
    name: String(row.profiles?.display_name || "Хэрэглэгч"), createdAt: String(row.created_at) };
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

export async function loadCommentVotes(foodId: string): Promise<CommentVote[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("comment_votes").select("target_key,user_id,reaction").eq("food_key", foodId);
  if (error) throw error;
  return data;
}

export async function saveCommentVote(foodId: string, vote: CommentVote) {
  if (!supabase) throw new Error("Supabase тохируулаагүй байна.");
  const { error } = await supabase.from("comment_votes").upsert({ food_key: foodId, ...vote },
    { onConflict: "food_key,target_key,user_id" });
  if (error) throw error;
}

export async function loadMyReviews(userId: string): Promise<{ id: string; foodId: string; foodName: string; restaurant: string; body: string; imageUrl: string | null; createdAt: string; upvotes: number; downvotes: number; commentCount: number; shareCount: number | null }[]> {
  if (!supabase) throw new Error("Supabase тохируулаагүй байна.");
  const { data, error } = await supabase.from("reviews")
    .select("id, food_id, body, image_url, created_at, foods(name), restaurants(name), review_reactions(reaction), review_replies(count)")
    .eq("user_id", userId).order("created_at", { ascending: false });
  if (error) throw error;
  const { data: shares, error: shareError } = await supabase.from("review_shares").select("review_id").in("review_id", (data ?? []).map(row => row.id));
  return (data ?? []).map((row: any) => ({ id: row.id, foodId: row.food_id,
    foodName: row.foods?.name ?? "Хоол", restaurant: row.restaurants?.name ?? "Хоолны газар",
    body: row.body ?? "", imageUrl: row.image_url, createdAt: row.created_at,
    upvotes: row.review_reactions?.filter((vote: any) => vote.reaction === "up").length ?? 0,
    downvotes: row.review_reactions?.filter((vote: any) => vote.reaction === "down").length ?? 0,
    commentCount: row.review_replies?.[0]?.count ?? 0,
    shareCount: shareError ? null : (shares ?? []).filter(share => share.review_id === row.id).length }));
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
