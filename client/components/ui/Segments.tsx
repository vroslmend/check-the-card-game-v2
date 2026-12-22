"use client";

import { useId } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/** One of a few, in one bubble. The filled spot slides to what you choose. */
export const Segments = <T extends number | string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
}) => {
  const id = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("flex rounded-full bg-ink/[0.07] p-1", className)}
    >
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          onClick={() => onChange(option)}
          className={cn(
            "relative h-10 flex-1 rounded-full text-sm font-bold transition-colors duration-200",
            option === value ? "text-ground" : "text-ink-muted hover:text-ink",
          )}
        >
          {option === value && (
            <motion.span
              aria-hidden
              layoutId={id}
              className="absolute inset-0 rounded-full bg-ink"
              transition={{ type: "spring", visualDuration: 0.28, bounce: 0.2 }}
            />
          )}
          <span className="relative">{option}</span>
        </button>
      ))}
    </div>
  );
};
