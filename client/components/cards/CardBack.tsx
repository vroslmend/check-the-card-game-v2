"use client";

import { Check } from "lucide-react";

interface CardBackProps {
  /** When set (deck stock pile), the count renders instead of the mark. */
  count?: number;
}

export function CardBack({ count }: CardBackProps) {
  // The faint inner edge is what keeps two backs that touch or overlap from
  // melting into one red shape.
  return (
    <div className="relative w-full h-full rounded-playing bg-accent flex items-center justify-center overflow-hidden shadow-[inset_0_0_0_1px_hsl(var(--accent-ink)/0.14)] @container/back">
      {typeof count === "number" ? (
        <span className="card-back-count font-game font-bold leading-none text-accent-ink">
          {count}
        </span>
      ) : (
        <Check className="w-[22%] h-[22%] text-accent-ink" strokeWidth={3} />
      )}
    </div>
  );
}
