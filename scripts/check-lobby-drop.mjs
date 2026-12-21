// A player who drops out of the lobby keeps their seat for a set time
// (docs/GAME_RULES.md section 11.D), and every absence gets all of it. The
// timer from an earlier absence must not end a later one, and one player coming
// back must not stop the timer of another who is still away.
//
// Drives the real compiled gameMachine. Run from the repo root, after
// npm run build:server-deps.

import { loadGame, sleep } from "./lib/game.mjs";
import { createReport } from "./lib/report.mjs";

const SEAT_KEPT_MS = 1500;
// A timer can fire a few milliseconds early by the wall clock.
const FULL_WINDOW_MS = SEAT_KEPT_MS - 25;
const PAST_WINDOW_MS = SEAT_KEPT_MS + 500;
const { openTable } = await loadGame({
  LOBBY_DISCONNECT_TIMEOUT_MS: SEAT_KEPT_MS,
  PEEK_DURATION_MS: 20,
  TURN_TIMER_MS: 600_000,
});

const [HOST, B, C] = ["host", "player-b", "player-c"];

const drop = (t, playerId) => {
  t.send({ type: "PLAYER_DISCONNECTED", playerId });
  return Date.now();
};
const comeBack = (t, playerId) =>
  t.send({
    type: "PLAYER_RECONNECTED",
    playerId,
    newSocketId: `s-${playerId}-back`,
  });
const seatLost = async (t, playerId, droppedAt) => {
  await t.waitFor((c) => !c.players[playerId], `${playerId} to go`, 5000);
  return Date.now() - droppedAt;
};
// Away, back, and away again before the first absence would have run out.
const dropTwice = async (t, playerId) => {
  drop(t, playerId);
  await sleep(800);
  comeBack(t, playerId);
  await sleep(200);
  return drop(t, playerId);
};

const scenarios = {
  async oneDrop(t, check) {
    const kept = await seatLost(t, B, drop(t, B));
    check(
      "a player who stays away loses the seat after the full time",
      kept >= FULL_WINDOW_MS,
      `${kept}ms`,
    );
  },

  async backInTime(t, check) {
    drop(t, B);
    await sleep(300);
    comeBack(t, B);
    await sleep(PAST_WINDOW_MS);
    check("a player who comes back keeps the seat", !!t.context().players[B]);
  },

  async twoDrops(t, check) {
    const kept = await seatLost(t, B, await dropTwice(t, B));
    check(
      "a second absence gets the full time too",
      kept >= FULL_WINDOW_MS,
      `${kept}ms`,
    );
  },

  async hostDropsTwice(t, check) {
    const kept = await seatLost(t, HOST, await dropTwice(t, HOST));
    check(
      "so does the host, and the role moves on when it ends",
      kept >= FULL_WINDOW_MS && t.context().gameMasterId === B,
      `${kept}ms, gameMasterId=${t.context().gameMasterId}`,
    );
  },

  async twoAway(t, check) {
    drop(t, B);
    await sleep(300);
    const droppedAt = drop(t, C);
    await sleep(300);
    comeBack(t, B);
    const kept = await seatLost(t, C, droppedAt);
    check(
      "one player coming back leaves another's time alone",
      kept >= FULL_WINDOW_MS && !!t.context().players[B],
      `${kept}ms`,
    );
  },

  async startedWithoutThem(t, check) {
    t.readyLobby();
    drop(t, C);
    await t.startRound(HOST);
    await sleep(PAST_WINDOW_MS);
    check(
      "a player who dropped before the start keeps the seat once it starts",
      !!t.context().players[C] && t.context().gameStage === "PLAYING",
      `stage=${t.context().gameStage}`,
    );
  },
};

const report = createReport();

// The scenarios run at once, so each reports into its own buffer.
const scenarioReports = await Promise.all(
  Object.entries(scenarios).map(async ([label, run]) => {
    const scenarioReport = createReport({ buffered: true });
    const table = openTable({
      gameId: `lobby-drop-${label}`,
      seed: 241,
      players: [HOST, B, C],
      label,
    });
    try {
      await run(table, scenarioReport.check);
    } catch (error) {
      scenarioReport.check(`${label} ran to the end`, false, error.message);
    }
    scenarioReport.check(
      `${label}: the actor never errored`,
      table.errors.length === 0,
    );
    table.stop();
    return scenarioReport;
  }),
);
for (const scenarioReport of scenarioReports) report.absorb(scenarioReport);

report.finish({
  passed: () => "\nEvery absence from the lobby gets its full time.",
  failed: () => "\nAn absence from the lobby can be cut short.",
});
