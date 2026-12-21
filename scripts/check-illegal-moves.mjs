// Sends the machine moves docs/GAME_RULES.md forbids and checks that nothing
// changes.
//
// The trap is that a move is refused for any reason at all, so a check that
// never reached the right moment would pass. Each forbidden move is therefore
// paired with a control, the closest legal move, which has to be accepted. Every
// move gets its own table dealt from the same seed, so one that is wrongly
// accepted cannot disturb the next.
//
// Run from the repo root, after npm run build:server-deps.

import { loadGame } from "./lib/game.mjs";
import { createReport } from "./lib/report.mjs";

// The windows are long so that only a move can change the state.
const { openTable } = await loadGame({
  PEEK_DURATION_MS: 5,
  ABILITY_PEEK_VIEW_DURATION_MS: 600_000,
  MATCHING_STAGE_DURATION_MS: 600_000,
  TURN_TIMER_MS: 600_000,
});
// The machine logs every turn phase at info, which buries the report. The
// logger has to be loaded after loadGame has set the environment.
const { default: logger } = await import("../server/dist/lib/logger.js");
logger.level = "warn";

const report = createReport();
const SEED = 7;
const FACE_RANKS = ["K", "Q", "J"];

const must = (reached, what) => {
  if (!reached) throw new Error(`never reached ${what}`);
};

const openGame = async () => {
  const table = openTable({
    gameId: "illegal-moves",
    seed: SEED,
    players: ["a", "b", "c"],
  });
  table.peekResults = [];
  table.actor.on("SEND_EVENT_TO_PLAYER", ({ payload }) => {
    if (payload.eventName === "ABILITY_PEEK_RESULT") {
      table.peekResults.push(payload);
    }
  });
  table.readyLobby();
  await table.startRound("a");
  return table;
};

// Plays plain turns until `find` returns something, and returns that.
const playTo = (table, what, find) => {
  for (let moves = 0; moves < 500; moves++) {
    const found = find(table.context());
    if (found) return found;
    table.step();
  }
  throw new Error(`never reached ${what}`);
};

const picture = (table) => {
  const { value, status, context } = table.snapshot();
  const parts = { ...context, value, status, peekResults: table.peekResults };
  return new Map(
    Object.entries(parts).map(([key, part]) => [key, JSON.stringify(part)]),
  );
};

const refused = (name, table, move) => {
  const before = picture(table);
  table.send(move);
  const after = picture(table);
  const changed = [...after.keys()].filter(
    (key) => after.get(key) !== before.get(key),
  );
  report.check(
    name,
    changed.length === 0,
    changed.length ? `changed ${changed.join(", ")}` : "",
  );
  table.stop();
};

const accepted = (name, table, move, happened) => {
  const before = table.context();
  table.send(move);
  report.check(`control: ${name}`, happened(table.context(), before));
  table.stop();
};

const pending = (c, playerId) => c.players[playerId].pendingDrawnCard;
const topDiscard = (c) => c.discardPile.at(-1);
const draw = (playerId) => ({ type: "DRAW_FROM_DECK", playerId });
const discardDrawn = (playerId) => ({ type: "DISCARD_DRAWN_CARD", playerId });
const callCheck = (playerId) => ({ type: "CALL_CHECK", playerId });
const swapIn = (playerId, handCardIndex) => ({
  type: "SWAP_AND_DISCARD",
  playerId,
  payload: { handCardIndex },
});
const match = (playerId, handCardIndex) => ({
  type: "ATTEMPT_MATCH",
  playerId,
  payload: { handCardIndex },
});
const useAbility = (playerId, payload) => ({
  type: "USE_ABILITY",
  playerId,
  payload,
});

const calledCheck = (playerId) => (c) =>
  c.checkDetails?.callerId === playerId && c.players[playerId].isLocked;

// Plays to an ordinary turn, of `playerId` if one is given.
const ordinaryTurn = async (playerId) => {
  const table = await openGame();
  const current = playTo(
    table,
    "an ordinary turn",
    (c) =>
      c.gameStage === "PLAYING" &&
      c.currentTurnSegment === "DRAW" &&
      (!playerId || c.currentPlayerId === playerId) &&
      c.currentPlayerId,
  );
  return { table, playerId: current };
};

const drawnFromDeck = async () => {
  const { table, playerId } = await ordinaryTurn();
  table.send(draw(playerId));
  must(
    pending(table.context(), playerId)?.source === "deck",
    "a card drawn from the deck",
  );
  return { table, playerId };
};

const drawnFromDiscard = async () => {
  const table = await openGame();
  const playerId = playTo(
    table,
    "a discard pile a player may draw from",
    (c) =>
      c.currentTurnSegment === "DRAW" &&
      topDiscard(c) &&
      !FACE_RANKS.includes(topDiscard(c).rank) &&
      c.currentPlayerId,
  );
  table.send({ type: "DRAW_FROM_DISCARD", playerId });
  must(
    pending(table.context(), playerId)?.source === "discard",
    "a card taken from the discard pile",
  );
  return { table, playerId };
};

const matchingWindow = async () => {
  const table = await openGame();
  const found = playTo(
    table,
    "a window in which a player holds a card that matches and one that does not",
    (c) => {
      if (!c.matchingOpportunity) return null;
      const { cardToMatch, remainingPlayerIDs } = c.matchingOpportunity;
      for (const playerId of remainingPlayerIDs) {
        const { hand } = c.players[playerId];
        const right = hand.findIndex((card) => card?.rank === cardToMatch.rank);
        const wrong = hand.findIndex(
          (card) => card && card.rank !== cardToMatch.rank,
        );
        if (right >= 0 && wrong >= 0) return { playerId, right, wrong };
      }
      return null;
    },
  );
  return { table, ...found };
};

const passedWindow = async () => {
  const window = await matchingWindow();
  const { table, playerId } = window;
  table.send({ type: "PASS_ON_MATCH_ATTEMPT", playerId });
  must(
    table.context().matchingOpportunity,
    "a window still open after one player passed",
  );
  return window;
};

const finalTurn = async () => {
  const table = await openGame();
  table.callCheck();
  const c = table.context();
  must(
    c.gameStage === "FINAL_TURNS" && c.currentTurnSegment === "DRAW",
    "a final turn",
  );
  return { table, playerId: c.currentPlayerId };
};

// One player has called Check and is locked with a full hand, the next has just
// discarded a King, and the third is still in play.
const kingAfterCheck = async (stage) => {
  const table = await openGame();
  const { owner, king } = playTo(
    table,
    "a turn before that of a player holding a King",
    (c) => {
      if (c.currentTurnSegment !== "DRAW") return null;
      const at = c.turnOrder.indexOf(c.currentPlayerId);
      const next = c.turnOrder[(at + 1) % c.turnOrder.length];
      const index = c.players[next].hand.findIndex(
        (card) => card?.rank === "K",
      );
      return index >= 0 ? { owner: next, king: index } : null;
    },
  );
  const locked = table.context().currentPlayerId;
  table.callCheck();
  table.send(draw(owner));
  table.send(swapIn(owner, king));
  table.step();
  if (stage === "swapping") {
    table.send(useAbility(owner, { action: "skip" }));
  }

  const c = table.context();
  const ability = c.abilityStack.at(-1);
  must(
    c.currentTurnSegment === "ABILITY" &&
      ability?.playerId === owner &&
      ability.stage === stage &&
      c.players[locked].isLocked &&
      c.players[locked].hand[0],
    `the ${stage} stage of a King with a locked player at the table`,
  );
  const other = c.turnOrder.find((id) => id !== owner && id !== locked);
  return { table, owner, locked, other };
};

const firstCard = (playerId) => ({ playerId, cardIndex: 0 });

console.log("\nA pass is final for that matching opportunity (section 7):");
{
  const { table, playerId, right } = await passedWindow();
  refused(
    "a player who passed cannot match with the right rank",
    table,
    match(playerId, right),
  );
}
{
  const { table, playerId, right } = await matchingWindow();
  accepted(
    "without the pass, the same card matches",
    table,
    match(playerId, right),
    (c, before) => topDiscard(c).id === before.players[playerId].hand[right].id,
  );
}
{
  const { table, playerId, wrong } = await passedWindow();
  refused(
    "a player who passed cannot attempt the wrong rank, so draws no penalty",
    table,
    match(playerId, wrong),
  );
}
{
  const { table, playerId, wrong } = await matchingWindow();
  accepted(
    "without the pass, the same card draws a penalty",
    table,
    match(playerId, wrong),
    (c, before) =>
      c.players[playerId].hand.filter(Boolean).length ===
      before.players[playerId].hand.filter(Boolean).length + 1,
  );
}

console.log("\nA locked player's cards cannot be swapped (section 9.D):");
const traded = (one, two) => (c, before) => {
  const card = (from, { playerId, cardIndex }) =>
    from.players[playerId].hand[cardIndex].id;
  return (
    card(c, one) === card(before, two) && card(c, two) === card(before, one)
  );
};
{
  const { table, owner, locked } = await kingAfterCheck("swapping");
  refused(
    "a swap cannot take a locked player's card as its source",
    table,
    useAbility(owner, {
      action: "swap",
      source: firstCard(locked),
      target: firstCard(owner),
    }),
  );
}
{
  const { table, owner, other } = await kingAfterCheck("swapping");
  accepted(
    "it can take an unlocked player's card as its source",
    table,
    useAbility(owner, {
      action: "swap",
      source: firstCard(other),
      target: firstCard(owner),
    }),
    traded(firstCard(other), firstCard(owner)),
  );
}
{
  const { table, owner, locked } = await kingAfterCheck("swapping");
  refused(
    "a swap cannot take a locked player's card as its target",
    table,
    useAbility(owner, {
      action: "swap",
      source: firstCard(owner),
      target: firstCard(locked),
    }),
  );
}
{
  const { table, owner, other } = await kingAfterCheck("swapping");
  accepted(
    "it can take an unlocked player's card as its target",
    table,
    useAbility(owner, {
      action: "swap",
      source: firstCard(owner),
      target: firstCard(other),
    }),
    traded(firstCard(owner), firstCard(other)),
  );
}

console.log("\nA locked player's cards cannot be peeked at (section 9.D):");
{
  const { table, owner, locked } = await kingAfterCheck("peeking");
  refused(
    "a peek cannot target a locked player's card",
    table,
    useAbility(owner, { action: "peek", targets: [firstCard(locked)] }),
  );
}
{
  const { table, owner, locked, other } = await kingAfterCheck("peeking");
  refused(
    "nor can it when an unlocked player's card is listed first",
    table,
    useAbility(owner, {
      action: "peek",
      targets: [firstCard(other), firstCard(locked)],
    }),
  );
}
{
  const { table, owner, other } = await kingAfterCheck("peeking");
  accepted(
    "a peek at an unlocked player's card shows it to the peeker",
    table,
    useAbility(owner, { action: "peek", targets: [firstCard(other)] }),
    (c) =>
      table.peekResults.length === 1 &&
      table.peekResults[0].playerId === owner &&
      table.peekResults[0].eventData.results[0].card.id ===
        c.players[other].hand[0].id,
  );
}

console.log("\nCheck cannot be called in the final turns (section 9.C):");
{
  const { table, playerId } = await finalTurn();
  refused(
    "a player on their final turn cannot call Check",
    table,
    callCheck(playerId),
  );
}
{
  const { table, playerId } = await finalTurn();
  accepted(
    "they can draw, so the turn is theirs",
    table,
    draw(playerId),
    (c) => pending(c, playerId)?.source === "deck",
  );
}
{
  const final = await finalTurn();
  final.table.stop();
  const { table, playerId } = await ordinaryTurn(final.playerId);
  accepted(
    "the same player can call Check on an ordinary turn",
    table,
    callCheck(playerId),
    calledCheck(playerId),
  );
}

console.log(
  "\nCheck cannot be called while another action is pending (section 9.A):",
);
{
  const { table, playerId } = await drawnFromDeck();
  refused(
    "a player who has drawn cannot call Check before discarding",
    table,
    callCheck(playerId),
  );
}
{
  const { table, playerId } = await ordinaryTurn();
  accepted(
    "the same player can call Check before drawing",
    table,
    callCheck(playerId),
    calledCheck(playerId),
  );
}

for (const [segment, during] of [
  ["MATCHING", "a matching window"],
  ["ABILITY", "an ability"],
]) {
  const table = await openGame();
  const playerId = playTo(
    table,
    `${during} on an ordinary turn`,
    (c) =>
      c.gameStage === "PLAYING" &&
      c.currentTurnSegment === segment &&
      c.currentPlayerId,
  );
  refused(
    `the player whose turn it is cannot call Check during ${during}`,
    table,
    callCheck(playerId),
  );
}

console.log("\nA drawn card cannot go into an empty slot (section 7):");
const drawnWithEmptySlot = async () => {
  const { table, playerId, right } = await matchingWindow();
  table.send(match(playerId, right));
  playTo(
    table,
    "the matcher's next turn",
    (c) => c.currentTurnSegment === "DRAW" && c.currentPlayerId === playerId,
  );
  table.send(draw(playerId));
  const { hand } = table.context().players[playerId];
  const empty = hand.indexOf(null);
  const filled = hand.findIndex(Boolean);
  must(
    pending(table.context(), playerId) && empty >= 0 && filled >= 0,
    "a drawn card beside an empty slot",
  );
  return { table, playerId, empty, filled };
};
{
  const { table, playerId, empty } = await drawnWithEmptySlot();
  refused(
    "a drawn card cannot be swapped into an empty slot",
    table,
    swapIn(playerId, empty),
  );
}
const swappedIn = (playerId, index) => (c, before) =>
  c.players[playerId].hand[index].id === pending(before, playerId).card.id &&
  topDiscard(c).id === before.players[playerId].hand[index].id;
{
  const { table, playerId, filled } = await drawnWithEmptySlot();
  accepted(
    "it can be swapped with a card in the same hand",
    table,
    swapIn(playerId, filled),
    swappedIn(playerId, filled),
  );
}

console.log(
  "\nA card taken from the discard pile has to be swapped in (section 6.A):",
);
{
  const { table, playerId } = await drawnFromDiscard();
  refused(
    "a card taken from the discard pile cannot be discarded again",
    table,
    discardDrawn(playerId),
  );
}
{
  const { table, playerId } = await drawnFromDiscard();
  accepted(
    "it can be swapped with a card in the hand",
    table,
    swapIn(playerId, 0),
    swappedIn(playerId, 0),
  );
}
{
  const { table, playerId } = await drawnFromDeck();
  accepted(
    "a card drawn from the deck can be discarded",
    table,
    discardDrawn(playerId),
    (c, before) =>
      !pending(c, playerId) &&
      topDiscard(c).id === pending(before, playerId).card.id,
  );
}

report.finish({
  passed: (checks) => `\nForbidden moves are refused (${checks} checks).`,
  failed: (failures) => `
${failures} illegal move check${failures === 1 ? "" : "s"} failed.

A forbidden move that changes anything is the game being wrong, and a control
that fails means the move it is paired with proves nothing. The section named
above each group in docs/GAME_RULES.md decides which moves are allowed.`,
});
