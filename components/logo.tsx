import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Track My Cash brand mark: emerald tile, gold open-coin ring ("money flowing in"),
 * and an editorial serif "T" monogram. Source of truth: public/logo-mark.svg
 */
export function LogoMark({ className, title = "Track My Cash" }: { className?: string; title?: string }) {
  const uid = useId().replace(/:/g, "");
  const bg = `tmc-bg-${uid}`;
  const gold = `tmc-gold-${uid}`;
  const sheen = `tmc-sheen-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label={title}
      className={cn("shrink-0 drop-shadow-[0_1px_2px_rgba(11,47,34,0.25)]", className)}
    >
      <defs>
        <linearGradient id={bg} x1="8" y1="4" x2="58" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#1f7354" />
          <stop offset="1" stopColor="#0b2f22" />
        </linearGradient>
        <linearGradient id={gold} x1="16" y1="14" x2="48" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#f4e2b5" />
          <stop offset="1" stopColor="#c49a52" />
        </linearGradient>
        <radialGradient
          id={sheen}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(18 10) rotate(55) scale(44)"
        >
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${bg})`} />
      <rect width="64" height="64" rx="16" fill={`url(#${sheen})`} />
      <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" stroke="#ffffff" strokeOpacity="0.1" />
      <path
        d="M44.02 19.98 A17 17 0 1 0 47.41 39.18"
        stroke={`url(#${gold})`}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="48.9" cy="29.1" r="2.1" fill={`url(#${gold})`} />
      <g fill="#f7f2e8">
        <rect x="22.6" y="22.4" width="18.8" height="3.4" rx="1" />
        <rect x="22.6" y="22.4" width="2.3" height="6.2" rx="1" />
        <rect x="39.1" y="22.4" width="2.3" height="6.2" rx="1" />
        <rect x="30.25" y="24" width="3.5" height="17" rx="0.6" />
        <rect x="27.4" y="39.4" width="9.2" height="2.4" rx="1.2" />
      </g>
    </svg>
  );
}

/** Mark + "Track My Cash" wordmark set in Fraunces. */
export function Logo({
  className,
  size = "md",
  subtitle,
}: {
  className?: string;
  size?: "sm" | "md";
  subtitle?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark className={size === "sm" ? "size-7" : "size-9"} />
      <div className="leading-none">
        <p
          className={cn(
            "font-serif font-medium tracking-tight text-foreground",
            size === "sm" ? "text-base" : "text-lg"
          )}
        >
          Track <span className="italic text-primary">My</span> Cash
        </p>
        {subtitle && (
          <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}
