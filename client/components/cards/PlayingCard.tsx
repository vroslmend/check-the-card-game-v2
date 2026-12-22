"use client";

import type { Card } from "shared-types";
import { CardBack } from "@/components/cards/CardBack";
import { CardFace } from "@/components/cards/CardArt";
import { motion } from "motion/react";
import { useEffect, useRef } from "react";

interface PlayingCardProps {
  card?: Card;
  onClick?: () => void;
  faceDown?: boolean;
  className?: string;
  /** How the card lay in the slot it is coming from, when that was the other
   *  way up. It turns over from there as it mounts. */
  turnFrom?: { up: boolean; card?: Card } | null;
  /** On the table a card can be picked up, and its shadow turns with it. */
  onTable?: boolean;
  /** Shown on the back in place of the mark (the deck). */
  backCount?: number;
}

export function PlayingCard({
  card,
  onClick,
  faceDown,
  className,
  turnFrom = null,
  onTable = false,
  backCount,
}: PlayingCardProps) {
  const showFront = !faceDown;

  const lastCardRef = useRef<Card | undefined>(card ?? turnFrom?.card);
  useEffect(() => {
    if (card) lastCardRef.current = card;
  }, [card]);
  // Always render the live prop when present — the ref exists only to keep
  // the last face visible while flipping back DOWN (card removed mid-flip).
  // Rendering the ref alone left the front face empty for the whole flip
  // whenever the card data and the flip arrived in one broadcast: a ref
  // write triggers no re-render, so the face only appeared on the next
  // unrelated render ("face pops in late" on slow connections).
  const faceCard = card ?? lastCardRef.current;

  // Only the turn a card makes on its way into a new slot waits for the card to
  // be off the table. Turning over in place starts at once.
  const arriving = useRef(!!turnFrom);
  useEffect(() => {
    arriving.current = false;
  }, []);
  const wait = arriving.current ? (showFront ? 0.08 : 0.24) : 0;

  // A card that has only been put down must not lean as if it were turning.
  const mountedUp = useRef(showFront);
  const hasTurned = useRef(!!turnFrom);
  if (mountedUp.current !== showFront) hasTurned.current = true;
  const lean = (degrees: number) => (hasTurned.current ? [0, degrees, 0] : 0);

  // 2D flip: the container sweeps scaleX 1 → -1 (through 0 at the midpoint,
  // which reads exactly like a Y-rotation edge-on) while the faces
  // opacity-swap at that midpoint — the visible face never depends on 3D
  // backface culling. No perspective / preserve-3d / backface-visibility
  // anywhere: permanent per-card 3D contexts are what Gecko composites into
  // seam-prone tiled surfaces (the Firefox/Zen hairlines), and the original
  // blank-face bug class dies with them too. The back face carries a static
  // scaleX(-1) so it reads unmirrored when the container is at -1.
  return (
    <div className={className} onClick={onClick}>
      <motion.div
        className="relative w-full h-full"
        initial={turnFrom ? (turnFrom.up ? "front" : "back") : false}
        variants={{
          // The skew is what a turning card does in perspective, for free.
          front: { scaleX: 1, skewY: lean(-7) },
          back: { scaleX: -1, skewY: lean(7) },
        }}
        animate={showFront ? "front" : "back"}
        transition={{ duration: 0.5, ease: "easeInOut", delay: wait }}
      >
        {onTable && <span data-shadow aria-hidden className="card-shadow" />}
        <motion.div
          className="absolute w-full h-full"
          // The front lies under the back and only the back fades, so the card
          // is never see-through halfway round. The front is there before the
          // back starts to go, and leaves once it is covered.
          variants={{ front: { opacity: 1 }, back: { opacity: 0 } }}
          transition={{ duration: 0, delay: wait + (showFront ? 0.17 : 0.32) }}
        >
          {faceCard && <CardFace card={faceCard} />}
        </motion.div>

        <motion.div
          className="absolute w-full h-full"
          style={{ scaleX: -1 }}
          variants={{ front: { opacity: 0 }, back: { opacity: 1 } }}
          // Edge-on, or both sides show at once.
          transition={{ duration: 0.04, delay: wait + 0.23 }}
        >
          <CardBack count={backCount} />
        </motion.div>
      </motion.div>
    </div>
  );
}
