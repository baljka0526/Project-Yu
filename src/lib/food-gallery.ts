import type { FeaturedReview, Food, FoodSlide } from "../types";
import { uniqueImages } from "./review-images";

export function isFeaturedReview(review: Pick<FeaturedReview, "upvotes" | "downvotes">): boolean {
  return review.upvotes > 10 || review.downvotes > 10;
}

export function foodGallerySlides(food: Food): FoodSlide[] {
  const firstPhoto = uniqueImages([food.photo, ...(food.photos ?? [])])[0];
  const slides: FoodSlide[] = firstPhoto ? [{ key: "original", image: firstPhoto,
    body: food.quote.trim() || food.originalReview?.body || "", author: food.originalReview, fallbackAuthor: food.originalReview, original: true }] : [];
  if (!firstPhoto && food.originalReview?.body.trim()) {
    slides.push({ key: "original", body: food.originalReview.body, author: food.originalReview, original: true });
  }
  const seen = new Set<string>();
  const featured = [...(food.featuredReviews ?? [])].filter(isFeaturedReview)
    .sort((a, b) => Math.max(b.upvotes, b.downvotes) - Math.max(a.upvotes, a.downvotes) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  let featuredCount = 0;
  for (const review of featured) {
    if (featuredCount === 9) break;
    if (review.id === food.originalReview?.id || seen.has(review.id)) continue;
    seen.add(review.id);
    const image = uniqueImages(review.images)[0];
    if (!image && !review.body.trim()) continue;
    slides.push({ key: review.id, image, body: review.body, author: review, fallbackAuthor: food.originalReview });
    featuredCount++;
  }
  return slides;
}
