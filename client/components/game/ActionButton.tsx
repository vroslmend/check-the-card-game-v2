import React from "react";
import type { Action } from "./ActionBarComponent";
import { Suit } from "shared-types";
import { SuitMark, isRedSuit } from "@/components/cards/CardArt";
import { cn } from "@/lib/utils";
import { play } from "@/lib/sounds";

/** Holding a button for this long confirms it. */
export const HOLD_MS = 1000;

const SUIT_OF: Record<string, Suit> = {
  "♥": Suit.Hearts,
  "♦": Suit.Diamonds,
  "♣": Suit.Clubs,
  "♠": Suit.Spades,
};

/** A card named on a button gets the deck's own suit, not the font's. */
const Words = ({ text }: { text: string }) => {
  const suit = SUIT_OF[text.at(-1) ?? ""];
  if (!suit) return text;
  return (
    <span className="flex items-center gap-1">
      {text.slice(0, -1)}
      <SuitMark
        suit={suit}
        className={cn(
          "h-[0.9em] w-[0.9em]",
          isRedSuit(suit) && "text-[hsl(var(--suit-red))]",
        )}
      />
    </span>
  );
};

const ActionButton: React.FC<{ action: Action }> = ({ action }) => {
  const {
    label,
    text,
    variant = "secondary",
    onClick,
    onPointerDown,
    onPointerUp,
    disabled = false,
    isHeld = false,
  } = action;

  return (
    <button
      type="button"
      className={cn(
        // CSS-only press and hover feedback: a JS press pose can strand when
        // the pointer sequence breaks, and a pseudo-class cannot.
        "relative flex h-11 shrink-0 select-none items-center justify-center overflow-hidden whitespace-nowrap rounded-full px-5 text-[0.9375rem] font-extrabold transition-[background-color,color,scale,opacity] duration-150 tiny:h-10 tiny:px-4 tiny:text-sm sideways:max-lg:px-3",
        variant === "primary"
          ? "action-key text-accent-ink"
          : "text-ink enabled:hover:bg-ink/10",
        "disabled:cursor-not-allowed disabled:opacity-45",
      )}
      // The words on the button have to be in its name, or someone who speaks
      // to their device cannot press it by saying what they see.
      aria-label={
        label.toLowerCase().includes(text.toLowerCase())
          ? label
          : `${text}, ${label}`
      }
      disabled={disabled}
      onClick={onClick}
      onPointerDown={(e) => {
        play("click");
        onPointerDown?.(e);
      }}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {onPointerDown && (
        <span
          aria-hidden
          className="absolute inset-0 origin-left bg-accent transition-transform ease-linear"
          style={{
            transform: `scaleX(${isHeld ? 1 : 0})`,
            transitionDuration: `${isHeld ? HOLD_MS : 160}ms`,
          }}
        />
      )}
      <span className={cn("relative", isHeld && "text-accent-ink")}>
        <Words text={text} />
      </span>
    </button>
  );
};

export default ActionButton;
