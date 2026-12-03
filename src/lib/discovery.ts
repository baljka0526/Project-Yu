import type { Food, UserLocation } from "../types";

export type DiscoveryTab = "nearby" | "budget";
export const nearbyWalkingMinutes = 15;
const budgetLimit = 20000;

export function distanceKm(food: Food, location: UserLocation | null) {
  if (location?.latitude == null || location.longitude == null || food.latitude == null || food.longitude == null) return null;
  const rad = (value: number) => (value * Math.PI) / 180;
  const dLat = rad(food.latitude - location.latitude);
  const dLon = rad(food.longitude - location.longitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(location.latitude)) * Math.cos(rad(food.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function walkingMinutes(food: Food, location: UserLocation | null) {
  const distance = distanceKm(food, location);
  return distance === null ? null : Math.ceil(distance * 1.25 / 0.075);
}

export function discoveryFoods(foods: Food[], tab: DiscoveryTab, location: UserLocation | null) {
  if (tab === "nearby" && (location?.latitude == null || location.longitude == null)) return [...foods];
  const eligible = foods.filter((food) => {
    if (tab === "budget") return food.priceMax > 0 && food.priceMax < budgetLimit;
    const minutes = walkingMinutes(food, location);
    return minutes !== null && minutes <= nearbyWalkingMinutes;
  });
  return eligible.sort((a, b) => (b.upvotes ?? 0) - (a.upvotes ?? 0));
}
