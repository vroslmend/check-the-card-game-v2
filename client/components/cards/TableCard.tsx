"use client";

import {
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import type { Card } from "shared-types";
import { cn } from "@/lib/utils";
import type { Place } from "@/lib/card-paths";
import { PlayingCard } from "./PlayingCard";

// Which way up each card was last drawn, so a card that changes slot and side
// in one update turns over on the way instead of arriving already turned.
const lastSide = new Map<string, { up: boolean; card?: Card }>();

interface TableCardProps extends Omit<ComponentProps<"div">, "children"> {
  id: string;
  place: Place;
  /** The face, when this client may see it. */
  card?: Card;
  backCount?: number;
  /** Rings and badges. They ride on the card but do not turn over with it. */
  children?: ReactNode;
}

/** A card lying in a slot. The slot is its parent element, and CardStage does
 *  all the moving. */
export function TableCard({
  id,
  place,
  card,
  backCount,
  className,
  children,
  ...rest
}: TableCardProps) {
  const up = !!card;
  const [turnFrom] = useState(() => {
    const last = lastSide.get(id);
    return last && last.up !== up ? last : null;
  });
  useEffect(() => {
    if (lastSide.size > 200) lastSide.clear();
    lastSide.set(id, { up, card });
  });

  return (
    <div
      {...rest}
      data-card={id}
      data-place={place}
      className={cn("group absolute inset-0 rounded-playing", className)}
    >
      <span data-shadow aria-hidden className="card-shadow" />
      <PlayingCard
        card={card}
        faceDown={!up}
        backCount={backCount}
        turnFrom={turnFrom}
        // A card you can pick up rises to meet the pointer and dips when
        // pressed. On the inner element, so a flight can own the outer one.
        className="h-full w-full transition-transform duration-150 ease-out group-data-[interactive=true]:group-hover:-translate-y-1 group-data-[interactive=true]:group-active:translate-y-0 group-data-[interactive=true]:group-active:scale-[0.97]"
      />
      {children}
    </div>
  );
}
