"use client";

import { useEffect, useState } from "react";
import { PublicCard } from "shared-types";
import { CardFace } from "./CardArt";
import { cn } from "@/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import { TableCard, restingAngle } from "./TableCard";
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

  // The seal and match chips come from the same broadcast that sends the card
  // on its way, so they wait for it to land.
  const topId = topCard?.id;
  const [landedId, setLandedId] = useState(topId);
  useEffect(() => {
    const t = setTimeout(() => setLandedId(topId), landsIn(topId));
    return () => clearTimeout(t);
  }, [topId]);
  const topInFlight = landedId !== topId;
  const secondId = secondCard?.id;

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
        {/* What is left of the pile, under the card on top of it. A deck gets
            thinner as it runs out. */}
        {count > 1 &&
          (faceDown ? (
            <div
              aria-hidden
              className="card-pile absolute inset-0 rounded-playing"
              style={
                {
                  "--layers": Math.min(6, Math.ceil(count / 8)),
                  rotate: `${restingAngle("deck", "")}deg`,
                } as React.CSSProperties
              }
            >
              <div className="card-stock card-stock-back h-full w-full rounded-playing" />
            </div>
          ) : (
            <>
              {count > 2 && (
                <div
                  aria-hidden
                  className="card-stock card-stock-front absolute inset-0 rounded-playing"
                  style={{
                    rotate: `${-restingAngle("discard", secondId ?? "")}deg`,
                  }}
                />
              )}
              {secondCard && "rank" in secondCard && (
                <div
                  aria-hidden
                  className="absolute inset-0"
                  style={{
                    rotate: `${restingAngle("discard", secondCard.id)}deg`,
                  }}
                >
                  <CardFace card={secondCard} />
                </div>
              )}
            </>
          ))}
        {hasCards && topCard && (
          <TableCard
            key={topCard.id}
            id={topCard.id}
            place={faceDown ? "deck" : "discard"}
            card={!faceDown && "rank" in topCard ? topCard : undefined}
            data-interactive={canInteract}
            // Standing a little proud of the pile is how a card says it can be
            // taken.
            data-offered={canInteract}
          />
        )}
        {faceDown && (
          <span
            aria-hidden
            className="absolute left-1/2 top-full mt-[calc(var(--w)*0.075+0.35rem)] -translate-x-1/2 text-[0.8125rem] font-bold tabular-nums text-ink-muted"
          >
            {count}
          </span>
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
              className="absolute -bottom-2 -left-2 z-20 rounded-full bg-[hsl(var(--paper))] p-1.5 text-[hsl(var(--paper-ink))] shadow-md"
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
              className="absolute -bottom-2 -left-2 z-20 rounded-full bg-[hsl(var(--paper))] p-1.5 text-[hsl(var(--paper-ink))] shadow-md"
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
