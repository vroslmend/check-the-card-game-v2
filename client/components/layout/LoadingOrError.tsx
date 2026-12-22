"use client";

import { PlayingCard } from "@/components/cards/PlayingCard";
import { CardRank, Suit } from "shared-types";
import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

const HEARTS = { id: "loading", suit: Suit.Hearts, rank: CardRank.Ace };

/** One card turning over and back while the table is on its way. It holds off
 *  for a moment: a connection that takes less than that shows nothing at all,
 *  because a loading screen that flashes past is worse than none. */
const LoadingOrError = ({
  message,
  blank = false,
}: {
  message: string;
  /** Holds the space and shows nothing. */
  blank?: boolean;
}) => {
  const reduced = useReducedMotion();
  const [waited, setWaited] = useState(false);
  const [long, setLong] = useState(false);
  const [up, setUp] = useState(false);
  useEffect(() => {
    const shown = setTimeout(() => setWaited(true), 350);
    const tooLong = setTimeout(() => setLong(true), 7000);
    return () => {
      clearTimeout(shown);
      clearTimeout(tooLong);
    };
  }, []);
  useEffect(() => {
    if (!waited || reduced) return;
    const first = setTimeout(() => setUp(true), 250);
    const rest = setInterval(() => setUp((v) => !v), 1200);
    return () => {
      clearTimeout(first);
      clearInterval(rest);
    };
  }, [waited, reduced]);

  return (
    <div
      role="status"
      className="flex h-full min-h-[200px] w-full flex-col items-center justify-center gap-5 bg-ground p-4 font-game transition-opacity duration-300"
      style={{ opacity: waited && !blank ? 1 : 0 }}
    >
      <PlayingCard card={HEARTS} faceDown={!up} className="h-28 w-20" />
      <p
        className="text-sm font-semibold text-ink-muted"
        suppressHydrationWarning
      >
        {long ? "Still trying to reach the server" : message}
      </p>
    </div>
  );
};

export default LoadingOrError;
