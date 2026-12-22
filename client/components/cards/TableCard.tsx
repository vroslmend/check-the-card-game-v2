"use client";

import {
  useEffect,
  useState,
  type ComponentProps,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { Card } from "shared-types";
import { cn } from "@/lib/utils";
import type { Place } from "@/lib/card-paths";
import { PlayingCard } from "./PlayingCard";

// Which way up each card was last drawn, so a card that changes slot and side
// in one update turns over on the way instead of arriving already turned.
const lastSide = new Map<string, { up: boolean; card?: Card; angle: number }>();

const pick = (key: string, from: number[]) => {
  let n = 7;
  for (const c of key) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return from[n % from.length]!;
};

/** Nobody lays a card down perfectly straight. In a hand the angle belongs to
 *  the slot and never to the card, or you could follow a face-down card by it. */
export const restingAngle = (place: Place, id: string) => {
  if (place === "deck") return -2;
  if (place === "held") return -3;
  if (place === "discard") return pick(id, [-7, 4, -3, 8, 2, -5, 6]);
  return pick(place, [-0.9, 0.7, 0.5, -0.6, 0.9, -0.4]);
};

interface TableCardProps extends Omit<ComponentProps<"div">, "children"> {
  id: string;
  place: Place;
  /** The face, when this client may see it. */
  card?: Card;
  /** Rings and badges. They ride on the card but do not turn over with it. */
  children?: ReactNode;
}

/** A card lying in a slot. The slot is its parent element, and CardStage does
 *  all the moving. */
export function TableCard({
  id,
  place,
  card,
  className,
  children,
  ...rest
}: TableCardProps) {
  const up = !!card;
  const angle = restingAngle(place, id);
  const [last] = useState(() => lastSide.get(id));
  const turnFrom = last && last.up !== up ? last : null;
  // Starts at the angle it had in its last slot, and settles into the new one
  // on the way.
  const [lie, setLie] = useState(last?.angle ?? angle);
  useEffect(() => setLie(angle), [angle]);
  useEffect(() => {
    if (lastSide.size > 200) lastSide.clear();
    lastSide.set(id, { up, card, angle });
  });

  // The card leans towards a mouse. Only while it is there: a standing 3D
  // context on every card is what drew hairlines through them in Firefox.
  const lean = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.x) / box.width - 0.5;
    const y = (e.clientY - box.y) / box.height - 0.5;
    e.currentTarget.style.setProperty(
      "--lean",
      `perspective(480px) translateY(-5%) rotateX(${(-y * 16).toFixed(1)}deg) rotateY(${(x * 18).toFixed(1)}deg)`,
    );
  };

  return (
    <div
      {...rest}
      data-card={id}
      data-place={place}
      onPointerMove={lean}
      onPointerLeave={(e) => e.currentTarget.style.removeProperty("--lean")}
      className={cn("group absolute inset-0 rounded-playing", className)}
    >
      <div
        className="absolute inset-0 rounded-playing transition-[rotate] duration-500 ease-out"
        style={{ rotate: `${lie}deg` }}
      >
        <div className="table-card h-full w-full rounded-playing">
          <PlayingCard
            card={card}
            faceDown={!up}
            turnFrom={turnFrom}
            onTable
            className="h-full w-full"
          />
          {children}
        </div>
      </div>
    </div>
  );
}
