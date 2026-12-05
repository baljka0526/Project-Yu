import type { Food, UserLocation } from "../types";
import type { MapLocation } from "./map-location";

export type DiscoveryTab = "all" | "nearby" | "budget";
export const nearbyWalkingMinutes = 15;
const budgetLimit = 20000;

export function distanceKm(food: Food, location: UserLocation | null) {
  if (location?.latitude == null || location.longitude == null || food.latitude == null || food.longitude == null) return null;
  return distanceKmBetweenPoints({ latitude: food.latitude, longitude: food.longitude }, { latitude: location.latitude, longitude: location.longitude });
}

export function distanceKmBetweenPoints(first: MapLocation, second: MapLocation) {
  const rad = (value: number) => (value * Math.PI) / 180;
  const dLat = rad(first.latitude - second.latitude);
  const dLon = rad(first.longitude - second.longitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(second.latitude)) * Math.cos(rad(first.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function walkingMinutesBetweenPoints(first: MapLocation, second: MapLocation) {
  return Math.ceil(distanceKmBetweenPoints(first, second) * 1.25 / 0.075);
}

export function walkingMinutes(food: Food, location: UserLocation | null) {
  if (location?.latitude == null || location.longitude == null || food.latitude == null || food.longitude == null) return null;
  return walkingMinutesBetweenPoints({ latitude: food.latitude, longitude: food.longitude }, { latitude: location.latitude, longitude: location.longitude });
}

export function discoveryFoods(foods: Food[], tab: DiscoveryTab, location: UserLocation | null) {
  const nearbyRank = (food: Food) => {
    const minutes = walkingMinutes(food, location);
    if (minutes === null) return 4;
    if (minutes <= 5) return 0;
    if (minutes <= nearbyWalkingMinutes) return 1;
    return minutes <= 30 ? 2 : 3;
  };
  const budgetRank = (food: Food) => food.priceMax <= 0 ? 2 : food.priceMax < budgetLimit ? 0 : 1;
  return [...foods].sort((a, b) => {
    if (tab === "nearby" && location?.latitude != null && location.longitude != null) {
      const byDistance = nearbyRank(a) - nearbyRank(b);
      if (byDistance) return byDistance;
    }
    if (tab === "budget") {
      const byBudget = budgetRank(a) - budgetRank(b) || (a.priceMax > 0 && b.priceMax > 0 ? a.priceMax - b.priceMax : 0);
      if (byBudget) return byBudget;
    }
    return (b.upvotes ?? 0) - (a.upvotes ?? 0)
      || (tab === "nearby" ? (walkingMinutes(a, location) ?? Infinity) - (walkingMinutes(b, location) ?? Infinity) : 0)
      || (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || a.id.localeCompare(b.id);
  });
}
