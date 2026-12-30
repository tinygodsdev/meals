import type { EffortLevel } from "../types";
import { EFFORT_LABELS } from "../types";

export function BrandMoonLogo({ className = "brand-logo" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 40 40"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M28 4a16 16 0 1 0 7 23A15 15 0 0 1 28 4" />
      <path d="M30 6q0 9 9 10q-9 1-9 10q-1-9-10-10q9-1 10-10" />
    </svg>
  );
}

const STROKE_PATHS = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  sandwich: "M3 12L18 3l3 9H3v7h18v-7M3 15q3 3 6 0t6 0t6 0M13 9h1",
  soup: "M2 11h20q-3 10-10 10T2 11M7 8q-2-1 0-4M12 8q-2-3 0-6M17 8q-2-1 0-4",
  sun: "M6 15a6 6 0 1 1 12 0M2 15h20M6 19h12M12 2v3M3 6l2 2M21 6l-2 2",
  hot: "M12 2q1 5-4 9l-2-3q-8 12 6 14q14-2 0-20ZM12 14q-6 7 0 8q6-2 0-8Z",
  leaf: "M6 18Q-1 5 21 3Q21 24 6 18L3 21M6 18L16 8",
  cloche: "M2 18h20M4 15a8 8 0 0 1 16 0zM12 7V4M10 4h4",
  dice: "M6 3H18Q21 3 21 6V18Q21 21 18 21H6Q3 21 3 18V6Q3 3 6 3M7.5 7.5h.6v.6h-.6zM12 12h.5v.5H12zM16 16h.6v.6H16z",
  history: "M3 11a9 9 0 1 1 1.8 6M3 4v7h6M12 7v5l3 2",
  filters:
    "M3 7h10m4 0h4M3 17h4m4 0h10M17 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
} as const;

export type BuffetIconName = keyof typeof STROKE_PATHS;

export function BuffetIcon({
  name,
  className = "",
  size = 20,
}: {
  name: BuffetIconName;
  className?: string;
  size?: number;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={STROKE_PATHS[name]} />
    </svg>
  );
}

export function EffortMeter({
  level,
  className = "",
}: {
  level: EffortLevel;
  className?: string;
}) {
  return (
    <span
      className={`effort-meter ${className}`.trim()}
      title={EFFORT_LABELS[level]}
    >
      <span className="effort-bars" aria-hidden="true">
        {[1, 2, 3].map((step) => (
          <b key={step} className={step <= level ? "lit" : ""} />
        ))}
      </span>
      <span>Усилие {level}</span>
    </span>
  );
}
