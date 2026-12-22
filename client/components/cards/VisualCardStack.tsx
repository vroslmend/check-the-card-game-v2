"use client";

import { useEffect, useState } from "react";
import { PublicCard } from "shared-types";
import { CardFace } from "./CardArt";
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
}

/** How far each card under the deck shows, as a share of a card's height. */
const LAYER = 2.4;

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
}: VisualCardStackProps) => {
  const hasCards = count > 0;
  const layers = faceDown ? Math.min(3, Math.ceil((count - 1) / 14)) : 0;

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
          "table-slot relative aspect-[5/7] w-[var(--pile)] rounded-playing [--w:var(--pile)]",
          canInteract ? "cursor-pointer" : "cursor-default",
        )}
      >
        {/* The cards under the top one. A deck gets thinner as it runs out, and
            a discard pile stays whole while its top card is on the move. */}
        {faceDown
          ? Array.from({ length: layers }, (_, i) => (
              <div
                key={i}
                aria-hidden
                className="card-under absolute inset-0"
                style={{ translate: `0 ${(layers - i) * LAYER}%` }}
              >
                <div className="card-stock card-stock-back h-full w-full rounded-playing" />
              </div>
            ))
          : secondCard &&
            "rank" in secondCard && (
              <div aria-hidden className="card-under absolute inset-0">
                <CardFace card={secondCard} />
              </div>
            )}
        {hasCards && topCard && (
          <TableCard
            key={topCard.id}
            id={topCard.id}
            place={faceDown ? "deck" : "discard"}
            card={!faceDown && "rank" in topCard ? topCard : undefined}
            backCount={faceDown ? count : undefined}
            data-interactive={canInteract}
          />
        )}
        {canInteract && (
          <span
            aria-hidden
            className="pile-open"
            style={{ bottom: `calc(${-layers * LAYER}% - 5px)` }}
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
              className="absolute -right-2 -top-2 z-20 rounded-full border border-hairline bg-surface p-1 text-ink shadow-sm"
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
              className="absolute -right-2 -top-2 z-20 rounded-full border border-hairline bg-surface p-1 text-ink shadow-sm"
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
