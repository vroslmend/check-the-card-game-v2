// Somebody who opens an invite link has no seat until they have typed a name
// and joined. Losing the connection before that must leave them at the prompt:
// there is nothing to rejoin, and trying sends them to the landing page. A
// player who does have a seat still has to get it back.
//
// Drives the client's real uiMachine and socket against the real compiled
// server. Run from the repo root, after npm run build:server-deps.

import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import { createActor, waitFor } from "xstate";
import { sleep } from "./lib/game.mjs";
import { createReport } from "./lib/report.mjs";
import { ORIGIN, startServer } from "./lib/server.mjs";

const { check, finish } = createReport();
const server = await startServer();
const host = server.player("Host");
const gameId = await host.createGame({ seats: 6 });

// Read when the client's socket module loads, so both come first.
process.env.NEXT_PUBLIC_WEBSOCKET_URL = server.url;
process.env.NEXT_PUBLIC_LOG_LEVEL = "silent";
const client = fileURLToPath(new URL("../client", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": client } });
const { uiMachine } = await jiti.import("@/machines/uiMachine");
const { socket } = await jiti.import("@/lib/socket");
socket.io.opts.extraHeaders = { Origin: ORIGIN };

// The client waits one second before it tries to rejoin.
const PAST_REJOIN_MS = 1300;

const connect = async () => {
  const connected = new Promise((resolve) => socket.once("connect", resolve));
  socket.connect();
  await connected;
};

// The part of UIMachineEffects in client/app/providers.tsx that matters here.
const openInvite = async () => {
  const actor = createActor(uiMachine, { input: { gameId } });
  const visited = [];
  actor.on("NAVIGATE", ({ path }) => visited.push(path));
  socket.on("connect", () => actor.send({ type: "CONNECT" }));
  socket.on("disconnect", () => actor.send({ type: "DISCONNECT" }));
  socket.on("GAME_STATE_UPDATE", (gameState) =>
    actor.send({ type: "CLIENT_GAME_STATE_UPDATED", gameState }),
  );
  actor.start();
  await connect();

  const at = (state) => actor.getSnapshot().matches({ inGame: state });
  return {
    actor,
    at,
    where: () => JSON.stringify(actor.getSnapshot().value),
    atPrompt: () =>
      at("promptToJoin") &&
      actor.getSnapshot().context.modal?.type === "rejoin" &&
      !visited.includes("/"),
    join: (playerName) =>
      actor.send({ type: "JOIN_GAME_REQUESTED", playerName, gameId }),
    reaches: (state) =>
      waitFor(actor, (s) => s.matches({ inGame: state }), {
        timeout: 5000,
      }).then(
        () => true,
        () => false,
      ),
    close: () => {
      actor.stop();
      socket.off();
      socket.disconnect();
    },
  };
};

{
  const page = await openInvite();
  check("an invite opens at the name prompt", page.atPrompt(), page.where());
  socket.disconnect();
  await connect();
  await sleep(300);
  check("a short drop leaves it there", page.atPrompt(), page.where());
  page.close();
}

{
  const page = await openInvite();
  socket.disconnect();
  await sleep(PAST_REJOIN_MS);
  await connect();
  await sleep(300);
  check("so does a longer one", page.atPrompt(), page.where());
  page.close();
}

{
  const page = await openInvite();
  page.join("Dropped");
  socket.disconnect();
  await sleep(PAST_REJOIN_MS);
  await connect();
  await sleep(300);
  check(
    "a drop while joining comes back to the prompt",
    page.atPrompt(),
    page.where(),
  );
  page.close();
}

{
  const page = await openInvite();
  socket.disconnect();
  await sleep(PAST_REJOIN_MS);
  page.join("Offline");
  await connect();
  check(
    "joining while offline goes through once the connection is back",
    await page.reaches("lobby"),
    page.where(),
  );

  const seat = page.actor.getSnapshot().context.localPlayerId;
  socket.disconnect();
  check(
    "a player with a seat who drops is reconnecting",
    page.at("disconnected"),
    page.where(),
  );
  await connect();
  const back = await page.reaches("lobby");
  await host.waitFor((s) => s.players[seat]?.isConnected, "the seat to return");
  check("and gets the same seat back", back, page.where());
  page.close();
}

await server.close();
finish({
  passed: () => "\nA drop at the name prompt loses nothing.",
  failed: () => "\nA drop at the name prompt costs the invite.",
});
