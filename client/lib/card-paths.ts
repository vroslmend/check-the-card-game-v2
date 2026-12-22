// How a card gets from one place on the table to another. Check is a memory
// game: every card is a red back, so following one with your eyes is the only
// way to know where it went. These paths are game rules in that sense, and
// scripts/check-card-paths.mjs holds them to it.
//
// Pure maths with no imports, so the check can load this file directly.

/** A card's box in table coordinates: centre, width and height. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** "deck", "discard", "held", or "hand:<player id>:<slot index>". */
export type Place = string;

export interface Seen {
  place: Place;
  /** Where the slot is, whatever the card is doing right now. */
  rest: Box;
  /** The slot's box as drawn right now, while the table is making room. */
  slid: Box;
  /** Where the card is drawn right now, mid-flight or not. */
  seen: Box;
}

export interface Move {
  id: string;
  /** slide: the table made room and this card came along. carry: somebody
   *  moved this card. trade: it changed places with another one. */
  kind: "slide" | "carry" | "trade";
  from: Box;
  to: Box;
  delay: number;
  duration: number;
  /** Signed sideways reach at the middle of the trip, in px. */
  bow: number;
}

export interface Pose {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  /** 0 on the table, 1 fully picked up. Drives the shadow. */
  lift: number;
}

const LIFT = 0.08;
const TILT_DEG = 3;
const SLIDE_MS = 320;
const DEAL_STEP_MS = 45;

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));
const isHand = (place: Place) => place.startsWith("hand:");
const ownerOf = (place: Place) => place.slice(5, place.lastIndexOf(":"));
const slotOf = (place: Place) =>
  Number(place.slice(place.lastIndexOf(":") + 1));

/** Time by distance, so a card crosses a phone and a desktop at a speed an eye
 *  can stay on. One fixed time made the longest trips the hardest to follow. */
export const flightMs = (from: Box, to: Box) =>
  clamp(300 + Math.hypot(to.x - from.x, to.y - from.y) * 0.95, 380, 920);

/** Speeds up and slows down with no jolt at either end, settling a little
 *  longer than it starts. */
const glide = (t: number) => {
  const u = clamp(t, 0, 1) ** 0.86;
  return u * u * u * (10 + u * (6 * u - 15));
};

const smooth = (t: number) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

/** How far each of two trading cards steps aside so that they pass without
 *  touching, both at their lifted size. */
export const laneWidth = (from: Box, to: Box) => {
  const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const nx = Math.abs((to.y - from.y) / d);
  const ny = Math.abs((to.x - from.x) / d);
  const room = 1 + LIFT + 0.1;
  const w = Math.max(from.w, to.w) * room;
  const h = Math.max(from.h, to.h) * room;
  return (
    Math.min(nx > 0.01 ? w / nx : Infinity, ny > 0.01 ? h / ny : Infinity) / 2
  );
};

/** Where the card is at `t`, from 0 to 1 of its own trip. */
export const poseAt = (move: Move, t: number): Pose => {
  const { from, to, bow, kind } = move;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const startScale = from.w / to.w;

  if (kind === "slide") {
    const e = glide(t);
    return {
      x: from.x + dx * e,
      y: from.y + dy * e,
      scale: startScale + (1 - startScale) * e,
      rotate: 0,
      lift: 0,
    };
  }

  // A trade leaves its slot sideways first, runs in its own lane and comes back
  // in at the far end. Anything else swings over in one shallow arc.
  const trade = kind === "trade";
  const e = trade ? glide((t - 0.1) / 0.84) : glide(t);
  const aside = trade
    ? smooth(t / 0.3) * smooth((1 - t) / 0.3)
    : Math.sin(Math.PI * e);
  const lift = smooth(t / 0.18) * smooth((1 - t) / 0.24);
  return {
    x: from.x + dx * e + (-dy / d) * bow * aside,
    y: from.y + dy * e + (dx / d) * bow * aside,
    scale: (startScale + (1 - startScale) * e) * (1 + LIFT * lift),
    rotate: clamp(dx / (to.w * 3), -1, 1) * TILT_DEG * Math.sin(Math.PI * e),
    lift,
  };
};

/** The most of one card that the other hides during the two trips, 0 to 1. */
export const worstOverlap = (a: Move, b: Move, stepMs = 24) => {
  let worst = 0;
  const end = Math.max(a.delay + a.duration, b.delay + b.duration);
  for (let ms = 0; ms <= end; ms += stepMs) {
    const p = poseAt(a, clamp((ms - a.delay) / a.duration, 0, 1));
    const q = poseAt(b, clamp((ms - b.delay) / b.duration, 0, 1));
    const pw = a.to.w * p.scale;
    const qw = b.to.w * q.scale;
    const ratio = a.to.h / a.to.w;
    const ox = Math.min((pw + qw) / 2 - Math.abs(p.x - q.x), pw, qw);
    const oy = Math.min(
      ((pw + qw) / 2) * ratio - Math.abs(p.y - q.y),
      pw * ratio,
      qw * ratio,
    );
    if (ox > 0 && oy > 0) {
      const small = Math.min(pw, qw);
      worst = Math.max(worst, (ox * oy) / (small * small * ratio));
    }
  }
  return worst;
};

// How far a trip may swing out, as a share of its length, straightest first.
const SWINGS = [0.09, -0.09, 0.18, -0.18, 0.28, -0.28];

/** Sends two cards that share a slot round each other: the straightest pair of
 *  paths on which neither hides the other. */
const partWays = (leaving: Move, entering: Move) => {
  const out = lengthOf(leaving);
  const into = lengthOf(entering);
  let best = Infinity;
  let pick = [SWINGS[0]!, SWINGS[0]!];
  for (const a of SWINGS) {
    for (const b of SWINGS) {
      const cost =
        worstOverlap(
          { ...leaving, bow: a * out },
          { ...entering, bow: b * into },
          40,
        ) +
        (Math.abs(a) + Math.abs(b)) * 0.25;
      if (cost < best) {
        best = cost;
        pick = [a, b];
      }
    }
  }
  leaving.bow = pick[0]! * out;
  entering.bow = pick[1]! * into;
};

/**
 * Compares the table before and after one update and says who moves, when, and
 * by which way round. `deck` is where dealt and penalty cards come from.
 */
export const planMoves = (
  before: ReadonlyMap<string, Seen>,
  after: ReadonlyMap<string, Seen>,
  deck: Box | undefined,
): Move[] => {
  const moves = new Map<string, Move & { origin: Place; place: Place }>();
  const at = new Map<Place, string>();
  for (const [id, card] of before) at.set(card.place, id);

  for (const [id, card] of after) {
    const old = before.get(id);
    if (!old) {
      // The next card of the deck, or a pile we have only just been shown, was
      // already lying there. A card in a hand came out of the deck.
      if (!isHand(card.place) || !deck) continue;
    } else if (old.place === card.place) {
      const shift = Math.hypot(
        old.rest.x - card.rest.x,
        old.rest.y - card.rest.y,
      );
      if (shift < 0.5 && Math.abs(old.rest.w - card.rest.w) < 0.5) continue;
      moves.set(id, {
        id,
        kind: "slide",
        from: old.slid,
        to: card.rest,
        delay: 0,
        duration:
          shift > card.rest.w ? flightMs(old.slid, card.rest) : SLIDE_MS,
        bow: 0,
        origin: old.place,
        place: card.place,
      });
      continue;
    }
    const from = old?.seen ?? deck!;
    moves.set(id, {
      id,
      kind: "carry",
      from,
      to: card.rest,
      delay: 0,
      duration: flightMs(from, card.rest),
      bow: 0,
      origin: old?.place ?? "deck",
      place: card.place,
    });
  }

  const carried = [...moves.values()].filter((m) => m.kind === "carry");
  const slides = [...moves.values()].filter((m) => m.kind === "slide");

  const dealt = carried.filter((m) => m.origin === "deck" && isHand(m.place));
  if (dealt.length > 2) {
    // One card to each player at a time, the way a dealer goes round.
    const seats = [...new Set(dealt.map((m) => ownerOf(m.place)))];
    dealt
      .sort(
        (a, b) =>
          slotOf(a.place) - slotOf(b.place) ||
          seats.indexOf(ownerOf(a.place)) - seats.indexOf(ownerOf(b.place)),
      )
      .forEach((m, i) => {
        m.delay = i * DEAL_STEP_MS;
        m.bow = bend(m);
      });
    return [...moves.values()];
  }

  for (const m of carried) {
    if (!isHand(m.origin) || !isHand(m.place)) continue;
    const other = moves.get(at.get(m.place) ?? "");
    if (other?.place === m.origin) {
      m.kind = "trade";
      // The same side of its own heading for both, so opposite sides of the
      // table's.
      m.bow = laneWidth(m.from, m.to);
      m.duration = clamp(flightMs(m.from, m.to) * 1.25, 760, 1050);
    }
  }

  const leaving = carried.find((m) => m.place === "discard");
  if (leaving) leaving.bow = bend(leaving);
  for (const m of carried) {
    if (m === leaving || m.kind === "trade") continue;
    m.bow = bend(m);
    if (isHand(m.origin)) {
      // A column closed up behind a match. Let the match leave first, then
      // close the gap flat on the table: nobody picked these cards up.
      m.kind = "slide";
      m.bow = 0;
      m.duration = SLIDE_MS + 100;
      m.delay = leaving ? leaving.duration * 0.7 : 0;
    } else if (leaving && isHand(m.place)) {
      // Into a slot another card is leaving. Wait until it is seen empty.
      m.delay = leaving.duration * 0.42;
      partWays(leaving, m);
    } else if (isHand(m.place) && slides.length > 0) {
      m.delay = SLIDE_MS * 0.4;
    }
  }
  if (leaving && slides.length > 0 && !carried.some((m) => m.delay > 0)) {
    for (const m of slides) m.delay = leaving.duration * 0.7;
  }
  return [...moves.values()];
};

const lengthOf = (m: { from: Box; to: Box }) =>
  Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y);

const bend = (m: { from: Box; to: Box }) =>
  Math.min(lengthOf(m) * SWINGS[0]!, m.to.w * 0.5);
