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
  originalReview?: Pick<Review, "body" | "displayName" | "avatarUrl" | "createdAt">;
};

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
  replies?: { id: string; userId: string; displayName: string; body: string; createdAt: string }[];
};

export type UserLocation = {
  label: string;
  latitude?: number;
  longitude?: number;
  timestamp?: number;
};
