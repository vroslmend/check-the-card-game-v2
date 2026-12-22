"use client";

import { useEffect, useState } from "react";
import { PublicCard } from "shared-types";
import { PlayingCard } from "./PlayingCard";
import { cn } from "@/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import { TableCard } from "./TableCard";
import { landsIn } from "./CardStage";
import { Equal, Lock } from "lucide-react";

interface VisualCardStackProps {
  title: string;
  count: number;
  topCard?: PublicCard | null;
  /** Card revealed underneath when the top card animates away. */
  secondCard?: PublicCard | null;
  faceDown?: boolean;
  canInteract?: boolean;
  onClick?: () => void;
  isSealed?: boolean;
  /** A matching window is open on this pile's top card. */
  isMatchTarget?: boolean;
  className?: string;
}

export const VisualCardStack = ({
  title,
  count,
  topCard,
  secondCard = null,
  faceDown = false,
  canInteract = false,
  onClick,
  isSealed = false,
  isMatchTarget = false,
  className,
}: VisualCardStackProps) => {
  const hasCards = count > 0;

  // The seal and match chips come from the same broadcast that sends the card
  // on its way, so they wait for it to land.
  const topId = topCard?.id;
  const [landedId, setLandedId] = useState(topId);
  useEffect(() => {
    const t = setTimeout(() => setLandedId(topId), landsIn(topId));
    return () => clearTimeout(t);
  }, [topId]);
  const topInFlight = landedId !== topId;

  return (
    <div className="flex flex-col items-center">
      <div
        aria-label={`${title}${count ? ` (${count})` : ""}`}
        onClick={onClick}
        className={cn(
          "relative w-[var(--own)] aspect-[5/7] rounded-playing",
          canInteract
            ? "cursor-pointer transition-[filter] hover:brightness-110"
            : "cursor-default",
          className,
        )}
      >
        <div
          aria-hidden
          className="absolute inset-0 rounded-playing border border-hairline"
        />
        {/* A still card under the top one keeps the pile whole while the top
            card flies away or a new one is on its way in. */}
        {count > 1 && (
          <div className="absolute inset-0" aria-hidden>
            {!faceDown && secondCard && "rank" in secondCard ? (
              <PlayingCard card={secondCard} className="h-full w-full" />
            ) : (
              <PlayingCard faceDown className="h-full w-full" />
            )}
          </div>
        )}
        {hasCards && topCard && (
          <TableCard
            key={topCard.id}
            id={topCard.id}
            place={faceDown ? "deck" : "discard"}
            card={!faceDown && "rank" in topCard ? topCard : undefined}
            backCount={faceDown ? count : undefined}
          />
        )}
        {/* Highlight as an inset accent border drawn OVER the stacked cards
            rather than an outer ring: an outer ring left the card's own
            hairline border visible as a gray seam between the ring and the
            white face in light mode. Coplanar with (and above) that border,
            this hugs the face cleanly and renders crisp at the corners. */}
        {canInteract && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-playing border-2 border-accent"
          />
        )}
        {/* Chips wait for the card to land (topInFlight). Sealed = "can't be
            DRAWN this turn" — but while the matching window is open the pile
            IS matchable, and a lock over an active match affordance read as a
            contradiction. The seal surfaces when the window closes, exactly
            when the next player faces the draw decision. */}
        <AnimatePresence>
          {isSealed && !isMatchTarget && !topInFlight && (
            <motion.span
              key="seal"
              aria-label="Sealed: can't be drawn this turn"
              className="absolute -top-2 -right-2 z-20 rounded-full border border-hairline bg-surface p-1 text-ink shadow-sm"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <Lock className="h-3 w-3" strokeWidth={2.5} />
            </motion.span>
          )}
          {isMatchTarget && !topInFlight && (
            <motion.span
              key="match"
              aria-label="Matching window open"
              className="absolute -top-2 -left-2 z-20 rounded-full border border-hairline bg-surface p-1 text-ink shadow-sm"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <Equal className="h-3 w-3" strokeWidth={2.5} />
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
