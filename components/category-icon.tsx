"use client";

import {
  Briefcase,
  Car,
  Coins,
  Film,
  HeartPulse,
  Home,
  Laptop,
  Repeat,
  ShoppingBag,
  Tag,
  TrendingUp,
  Utensils,
  Zap,
  ArrowLeftRight,
} from "lucide-react";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  utensils: Utensils,
  home: Home,
  car: Car,
  repeat: Repeat,
  "shopping-bag": ShoppingBag,
  zap: Zap,
  "heart-pulse": HeartPulse,
  film: Film,
  tag: Tag,
  briefcase: Briefcase,
  laptop: Laptop,
  "trending-up": TrendingUp,
  coins: Coins,
  transfer: ArrowLeftRight,
};

export function CategoryIcon({
  name,
  color,
  size = "md",
}: {
  name?: string;
  color?: string;
  size?: "sm" | "md" | "lg";
}) {
  const Icon = ICON_MAP[name ?? "tag"] ?? Tag;
  const dims =
    size === "sm"
      ? "size-7 rounded-lg"
      : size === "lg"
        ? "size-10 rounded-xl"
        : "size-8 rounded-lg";
  const iconDims =
    size === "sm" ? "size-3.5" : size === "lg" ? "size-5" : "size-4";

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${dims}`}
      style={{
        backgroundColor: color ? `${color}18` : "var(--muted)",
        color: color || "var(--foreground)",
      }}
    >
      <Icon className={iconDims} />
    </span>
  );
}
