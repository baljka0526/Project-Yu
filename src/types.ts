export type Food = {
  id: string;
  name: string;
  restaurantId: string;
  restaurant: string;
  category: string;
  priceMin: number;
  priceMax: number;
  photo: string;
  photos?: string[];
  featuredReviews?: FeaturedReview[];
  quote: string;
  address: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  upvotes?: number;
  downvotes?: number;
  commentCount?: number;
  shareCount?: number;
  tagVoterCount?: number;
  createdAt?: string;
  demo?: boolean;
  originalReview?: ReviewExcerpt;
};

export type ReviewExcerpt = Pick<Review, "body" | "displayName" | "avatarUrl" | "createdAt"> & { id?: string };
export type FeaturedReview = ReviewExcerpt & { id: string; images: string[]; upvotes: number; downvotes: number };
export type FoodSlide = { key: string; image?: string; body: string; author?: ReviewExcerpt; original?: boolean; fallbackAuthor?: ReviewExcerpt };

export type Profile = {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
};

export type Review = {
  id: string;
  foodId: string;
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  label: string;
  body: string;
  imageUrl?: string | null;
  imageUrls?: string[];
  createdAt: string;
  upvotes: number;
  downvotes: number;
  replies?: { id: string; userId: string; displayName: string; avatarUrl?: string | null; body: string; createdAt: string }[];
};

export type UserLocation = {
  label: string;
  latitude?: number;
  longitude?: number;
  timestamp?: number;
};
