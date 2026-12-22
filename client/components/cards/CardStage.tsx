"use client";

import { Component, createRef, type ReactNode } from "react";
import {
  planMoves,
  poseAt,
  type Box,
  type Move,
  type Seen,
} from "@/lib/card-paths";

const FRAMES = 32;

interface Flight {
  animations: Animation[];
  landsAt: number;
}

const flights = new Map<string, Flight>();

/** Milliseconds until this card reaches its slot, 0 when it is already there.
 *  Sounds, chips and stamps wait on it so they land with the card. */
export const landsIn = (cardId: string | undefined) =>
  Math.max(0, (flights.get(cardId ?? "")?.landsAt ?? 0) - performance.now());

/** Milliseconds until nothing on the table is moving. */
export const settlesIn = () => {
  const now = performance.now();
  let last = now;
  for (const flight of flights.values()) last = Math.max(last, flight.landsAt);
  return last - now;
};

const land = (id: string, el: HTMLElement) => {
  flights.get(id)?.animations.forEach((a) => a.cancel());
  flights.delete(id);
  el.style.zIndex = "";
};

const fly = (el: HTMLElement, move: Move, order: number) => {
  land(move.id, el);
  const poses = Array.from({ length: FRAMES + 1 }, (_, i) =>
    poseAt(move, i / FRAMES),
  );
  const timing: KeyframeAnimationOptions = {
    duration: move.duration,
    delay: move.delay,
    fill: "backwards",
  };
  const travel = el.animate(
    poses.map((p) => ({
      transform: `translate(${p.x - move.to.x}px, ${p.y - move.to.y}px) rotate(${p.rotate}deg) scale(${p.scale})`,
    })),
    timing,
  );
  const animations = [travel];
  const shadow = el.querySelector<HTMLElement>("[data-shadow]");
  if (shadow) {
    animations.push(
      shadow.animate(
        poses.map((p) => ({ opacity: p.lift })),
        timing,
      ),
    );
  }
  // Carried cards pass over the ones that stay on the table.
  el.style.zIndex = String(40 + order);
  flights.set(move.id, {
    animations,
    landsAt: performance.now() + move.delay + move.duration,
  });
  travel.onfinish = () => {
    if (flights.get(move.id)?.animations[0] === travel) land(move.id, el);
  };
};

// Slides use the separate translate and scale properties, so when the table
// makes room under a card that is already in the air, its path bends instead of
// being cut short.
const slides = new WeakMap<Element, Animation>();

const slide = (el: HTMLElement, move: Move) => {
  slides.get(el)?.cancel();
  const animation = el.animate(
    Array.from({ length: FRAMES + 1 }, (_, i) => {
      const p = poseAt(move, i / FRAMES);
      return {
        translate: `${p.x - move.to.x}px ${p.y - move.to.y}px`,
        scale: String(p.scale),
      };
    }),
    { duration: move.duration, delay: move.delay, fill: "backwards" },
  );
  slides.set(el, animation);
  animation.onfinish = () => {
    if (slides.get(el) === animation) slides.delete(el);
  };
};

/** The slot's box, moved to where a slide still in progress is drawing it. */
const slidBox = (el: Element, rest: Box): Box => {
  if (!slides.has(el)) return rest;
  const { translate, scale } = getComputedStyle(el);
  const [dx = 0, dy = 0] = translate.split(" ").map((n) => parseFloat(n) || 0);
  const zoom = parseFloat(scale) || 1;
  return {
    x: rest.x + dx,
    y: rest.y + dy,
    w: rest.w * zoom,
    h: rest.h * zoom,
  };
};

interface Sight extends Seen {
  el: HTMLElement;
}

interface CardStageProps {
  children: ReactNode;
  className?: string;
  /** The board has just replaced the lobby, so the hands on it were never seen
   *  being dealt. */
  dealOnMount?: boolean;
  reducedMotion?: boolean;
}

/**
 * Moves every card on the table. Cards are drawn at rest in ordinary layout,
 * inside a slot, and know nothing about moving: when an update puts a card in
 * another slot, this compares the two and flies it from where it was last seen.
 * The end of every flight is the plain layout, so a dropped frame or a late
 * update can cost smoothness but never leave a card in the wrong place.
 *
 * A class because getSnapshotBeforeUpdate is the only place React lets you look
 * at the table after it has decided to change and before it has.
 *
 * Nothing between a card and this element may form a stacking context (opacity,
 * transform, filter, z-index), or the card flies underneath its neighbours.
 */
export class CardStage extends Component<CardStageProps> {
  private root = createRef<HTMLDivElement>();
  private windowSize = "";

  private look(): Map<string, Sight> {
    const root = this.root.current;
    const sights = new Map<string, Sight>();
    if (!root) return sights;
    const frame = root.getBoundingClientRect();
    // The board shrinks for a moment on CHECK. Measure as if it had not.
    const zoom = frame.width / root.offsetWidth || 1;
    const boxOf = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return {
        x: (r.x + r.width / 2 - frame.x) / zoom,
        y: (r.y + r.height / 2 - frame.y) / zoom,
        w: r.width / zoom,
        h: r.height / zoom,
      };
    };
    for (const el of root.querySelectorAll<HTMLElement>("[data-card]")) {
      const rest = boxOf(el.parentElement!);
      sights.set(el.dataset.card!, {
        el,
        place: el.dataset.place!,
        rest,
        slid: slidBox(el, rest),
        seen: boxOf(el),
      });
    }
    return sights;
  }

  private play(before: Map<string, Sight>) {
    const after = this.look();
    let deck: Box | undefined;
    for (const seen of after.values()) {
      if (seen.place === "deck") deck = seen.rest;
    }
    // A new window size lays the whole table out again. That is not a move, so
    // nothing should look like one.
    const windowSize = `${window.innerWidth}x${window.innerHeight}`;
    const resized = this.windowSize !== "" && this.windowSize !== windowSize;
    this.windowSize = windowSize;
    const moves = planMoves(before, after, deck).filter(
      (move) => !(resized && move.kind === "slide"),
    );
    moves.forEach((move, i) => {
      const el = after.get(move.id)!.el;
      if (this.props.reducedMotion) {
        if (move.kind !== "slide") el.animate({ opacity: [0, 1] }, 200);
      } else if (move.kind === "slide") slide(el, move);
      else fly(el, move, i);
    });
  }

  componentDidMount() {
    if (this.props.dealOnMount) this.play(new Map());
  }

  getSnapshotBeforeUpdate() {
    return this.look();
  }

  componentDidUpdate(
    _props: CardStageProps,
    _state: unknown,
    before: Map<string, Sight>,
  ) {
    this.play(before);
  }

  render() {
    return (
      <div ref={this.root} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}
