// A player who takes a card from the discard pile and then does nothing has it
// swapped with the first card in their grid (docs/GAME_RULES.md section 6.C).
// The turn timer fires once, so if that swap is refused the turn never ends and
// the whole table is stuck. A match leaves an empty slot behind, which is how
// the first slot comes to hold no card.
//
// Drives the real compiled gameMachine. Run from the repo root, after
// npm run build:server-deps.

import { loadGame, sleep } from "./lib/game.mjs";
import { createReport } from "./lib/report.mjs";

// The machine never waits less than 1s, however short this is set.
const TURN_TIMER_MS = 1100;
const { openTable } = await loadGame({
  PEEK_DURATION_MS: 5,
  MATCHING_STAGE_DURATION_MS: 600_000,
  TURN_TIMER_MS,
});

const { check, finish } = createReport();
const FACE_RANKS = ["K", "Q", "J"];

const mayDrawDiscard = (c) => {
  const top = c.discardPile.at(-1);
  return (
    c.currentTurnSegment === "DRAW" &&
    top &&
    !FACE_RANKS.includes(top.rank) &&
    !c.lockedCardIds.includes(top.id)
  );
};

// Plays one seeded game to a turn that may draw from the discard pile, taken by
// somebody who has matched away their first card if `withGap` is set.
const playTo = async (seed, withGap) => {
  const table = openTable({
    gameId: `idle-turn-${seed}`,
    seed,
    players: ["a", "b", "c"],
  });
  table.readyLobby();
  await table.startRound("a");
  let matcher = null;
  for (let moves = 0; moves < 400; moves++) {
    const c = table.context();
    if (c.gameStage !== "PLAYING") break;
    const current = c.currentPlayerId;
    if (mayDrawDiscard(c) && (withGap ? current === matcher : true)) {
      return { table, playerId: current };
    }
    const window = c.matchingOpportunity;
    const canMatchFirst =
      withGap &&
      !matcher &&
      window?.remainingPlayerIDs.find(
        (id) => c.players[id].hand[0]?.rank === window.cardToMatch.rank,
      );
    if (canMatchFirst) {
      matcher = canMatchFirst;
      table.send({
        type: "ATTEMPT_MATCH",
        playerId: matcher,
        payload: { handCardIndex: 0 },
      });
    } else {
      table.step();
    }
  }
  table.stop();
  return null;
};

const reach = async (withGap) => {
  for (let seed = 1; seed <= 60; seed++) {
    const found = await playTo(seed, withGap);
    if (found) return found;
  }
  throw new Error(
    `no seed reached a turn ${withGap ? "with" : "without"} a gap`,
  );
};

const idleAfterDrawing = async (withGap) => {
  const { table, playerId } = await reach(withGap);
  table.send({ type: "DRAW_FROM_DISCARD", playerId });
  const { hand, pendingDrawnCard } = table.context().players[playerId];
  const first = hand.findIndex(Boolean);
  if (pendingDrawnCard?.source !== "discard" || first > 0 !== withGap) {
    throw new Error("the position is not the one this check needs");
  }
  await sleep(TURN_TIMER_MS + 400);
  const after = table.context();
  const result = {
    ended: after.currentTurnSegment !== "DISCARD",
    swapped:
      after.players[playerId].hand[first]?.id === pendingDrawnCard.card.id &&
      after.discardPile.at(-1).id === hand[first].id,
    gapKept: after.players[playerId].hand
      .slice(0, first)
      .every((card) => card === null),
  };
  table.stop();
  return result;
};

const [full, gap] = await Promise.all([
  idleAfterDrawing(false),
  idleAfterDrawing(true),
]);

check("with a full hand, the timer ends an idle turn", full.ended);
check("and swaps the drawn card with the first card", full.swapped);
check("with the first slot empty, the timer still ends the turn", gap.ended);
check("and swaps with the first card that is there", gap.swapped);
check("and leaves the empty slot empty", gap.gapKept);

finish({
  passed: () => "\nAn idle turn always ends.",
  failed: () => "\nAn idle player can hold up the table.",
});
