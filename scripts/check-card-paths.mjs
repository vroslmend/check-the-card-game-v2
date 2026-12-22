// Guards the one thing a memory game cannot get wrong on screen: every card is
// the same red back, so if two of them cover each other on the way, nobody can
// say which is which afterwards.
//
// Plays every pair of slots on a full table through the real path maths and
// asserts that
//   - cards trading places pass side by side
//   - a card swapped into a hand waits until the old one has left the slot
//   - no trip is faster than an eye can follow, and none has a sudden step
//   - every trip starts and ends exactly in its slot
//   - a card nobody moved is not picked up
//
// Needs no build: Node reads the TypeScript file directly.

import { planMoves, poseAt, worstOverlap } from "../client/lib/card-paths.ts";

const failures = [];
const check = (ok, message) => {
  if (!ok && failures.length < 20) failures.push(message);
  return ok;
};

// Card widths on a phone, a tablet and a desktop, with the slot spacing each has.
const TABLES = [
  { name: "phone", w: 37, own: 59, width: 393, height: 700, gap: 4 },
  { name: "tablet", w: 56, own: 80, width: 820, height: 1050, gap: 8 },
  { name: "desktop", w: 84, own: 100, width: 1440, height: 840, gap: 8 },
];

const box = (x, y, w) => ({ x, y, w, h: w * 1.4 });
const still = (place, rest) => ({
  place,
  rest,
  slid: rest,
  seen: rest,
});

const slotsOf = (t) => {
  const slots = [];
  const hand = (owner, cx, cy, w) => {
    for (let i = 0; i < 6; i++) {
      const col = (i % 3) - 1;
      const row = i < 3 ? -0.5 : 0.5;
      slots.push([
        `hand:${owner}:${i}`,
        box(cx + col * (w + t.gap), cy + row * (w * 1.4 + t.gap), w),
      ]);
    }
  };
  hand("a", t.width * 0.18, t.height * 0.16, t.w);
  hand("b", t.width * 0.5, t.height * 0.16, t.w);
  hand("c", t.width * 0.82, t.height * 0.16, t.w);
  hand("me", t.width * 0.5, t.height * 0.78, t.own);
  return slots;
};

const STEP_MS = 1000 / 60;
// Of the table's diagonal in one frame, about 35 degrees of view a second at the
// distance people hold a phone or sit from a desk.
const MAX_STEP = 0.026;
const at = (m, ms) =>
  poseAt(m, Math.min(1, Math.max(0, (ms - m.delay) / m.duration)));

const checkTrip = (label, m, slot) => {
  const first = poseAt(m, 0);
  const last = poseAt(m, 1);
  check(
    Math.hypot(first.x - m.from.x, first.y - m.from.y) < 0.01 &&
      Math.abs(first.scale * m.to.w - m.from.w) < 0.01,
    `${label}: does not start where the card was`,
  );
  check(
    Math.hypot(last.x - slot.x, last.y - slot.y) < 0.01 &&
      Math.abs(last.scale - 1) < 0.001 &&
      Math.abs(last.rotate) < 0.001,
    `${label}: does not end in its slot`,
  );
  let prev = first;
  let fastest = 0;
  for (let ms = STEP_MS; ms <= m.duration; ms += STEP_MS) {
    const p = poseAt(m, ms / m.duration);
    fastest = Math.max(fastest, Math.hypot(p.x - prev.x, p.y - prev.y));
    prev = p;
  }
  return fastest;
};

let trades = 0;
let worstTrade = 0;
let worstInto = 0;
let worstStep = 0;
for (const t of TABLES) {
  const slots = slotsOf(t);
  const limit = Math.hypot(t.width, t.height) * MAX_STEP;

  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const [pa, a] = slots[i];
      const [pb, b] = slots[j];
      const before = new Map([
        ["x", still(pa, a)],
        ["y", still(pb, b)],
      ]);
      const after = new Map([
        ["x", still(pb, b)],
        ["y", still(pa, a)],
      ]);
      const moves = planMoves(before, after, undefined);
      const label = `${t.name}: ${pa} for ${pb}`;
      if (
        !check(
          moves.length === 2 && moves.every((m) => m.kind === "trade"),
          `${label}: not seen as a trade`,
        )
      )
        continue;
      trades++;
      const [mx, my] = moves;
      worstStep = Math.max(
        worstStep,
        checkTrip(label, mx, b) / limit,
        checkTrip(label, my, a) / limit,
      );
      const worst = worstOverlap(mx, my, STEP_MS);
      worstTrade = Math.max(worstTrade, worst);
      check(
        worst <= 0.25,
        `${label}: the two cards cover each other by ${Math.round(worst * 100)}%`,
      );
    }
  }

  const mid = { x: t.width / 2, y: t.height * 0.47 };
  const pile = (dx) => box(mid.x + dx * (t.own + 16), mid.y, t.own);
  const held = pile(0);
  const discard = pile(1);
  const deck = pile(-1);
  for (const [place, slot] of slots) {
    const label = `${t.name}: drawn card into ${place}`;
    const moves = planMoves(
      new Map([
        ["old", still(place, slot)],
        ["new", still("held", held)],
      ]),
      new Map([
        ["old", still("discard", discard)],
        ["new", still(place, slot)],
      ]),
      deck,
    );
    const out = moves.find((m) => m.id === "old");
    const into = moves.find((m) => m.id === "new");
    if (!check(out && into, `${label}: a card did not move`)) continue;
    worstStep = Math.max(
      worstStep,
      checkTrip(label, out, discard) / limit,
      checkTrip(label, into, slot) / limit,
    );
    const worst = worstOverlap(out, into, STEP_MS);
    worstInto = Math.max(worstInto, worst);
    check(
      worst <= 0.35,
      `${label}: the two cards cover each other by ${Math.round(worst * 100)}%`,
    );
    const leaves = at(out, into.delay);
    check(
      Math.hypot(leaves.x - slot.x, leaves.y - slot.y) > slot.w * 0.35,
      `${label}: the new card sets off before the slot is seen to empty`,
    );
  }

  // A penalty widens the hand it lands in. Its neighbours make room flat.
  const shifted = (b) => ({ ...b, x: b.x - 20 });
  const moves = planMoves(
    new Map([
      ["n1", still("hand:a:0", slots[0][1])],
      ["n2", still("hand:a:3", slots[3][1])],
      ["top", still("deck", deck)],
    ]),
    new Map([
      ["n1", still("hand:a:0", shifted(slots[0][1]))],
      ["n2", still("hand:a:3", shifted(slots[3][1]))],
      ["top", still("hand:a:2", slots[2][1])],
    ]),
    deck,
  );
  for (const m of moves) {
    const lifted = Math.max(
      ...Array.from({ length: 40 }, (_, i) => poseAt(m, i / 39).lift),
    );
    if (m.id === "top")
      check(
        lifted > 0.9 && m.from === deck,
        `${t.name}: a penalty card does not come from the deck`,
      );
    else check(lifted === 0, `${t.name}: a card nobody moved was picked up`);
  }
}

check(
  worstStep <= 1,
  `the fastest trip moves ${(worstStep * MAX_STEP * 100).toFixed(1)}% of the table in one frame`,
);

if (failures.length) {
  console.error("FAIL: cards cannot be followed");
  for (const f of failures) console.error("  " + f);
  process.exit(1);
}
console.log(
  `PASS: ${trades} trades, worst overlap ${Math.round(worstTrade * 100)}%, ${Math.round(worstInto * 100)}% into a hand, fastest step ${(worstStep * MAX_STEP * 100).toFixed(1)}% of the table`,
);
