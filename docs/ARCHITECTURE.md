# Architecture

How the code is divided, and what happens between a click and everybody's screen. The rules are in [GAME_RULES.md](./GAME_RULES.md). Where this document and the code disagree, the code is right.

Four things hold everywhere:

- The server decides. A client asks for a move, and the server accepts or refuses it.
- Each game is one XState actor in the memory of one server process. There is no database.
- Every view of the game is built for one player by `generatePlayerView`, which hides what that player may not see.
- The client draws the last view it was sent. It decides which buttons to offer, never what a move does.

## 1. The three packages

**`shared-types`** is the contract: the redacted game state (`ClientCheckGameState`), the socket events (`SocketEventName`) and the moves a player can send (`PlayerActionType`). Both halves import its build, so run `npm run build:shared` after changing it.

**`server`** owns the rules and all game state.

- `server/src/index.ts`: sockets, sessions, reconnect tokens, limits and the map of running games.
- `server/src/game-machine.ts`: the rules, as one XState machine, `gameMachine`.
- `server/src/state-redactor.ts`: `generatePlayerView`.
- `server/src/types.ts`: the unredacted state, `GameContext`.
- `server/src/lib/`: deck and scoring, rate limiter, logger, and a random source that a check can seed to replay a game.

**`client`** is a Next.js app around one XState machine, `uiMachine`.

- `client/app/providers.tsx` creates one actor from `client/machines/uiMachine.ts` for the life of the page. Its `UIMachineEffects` connects the actor to the socket and router.
- `client/context/GameUIContext.ts` has the hooks components use: `useUISelector` to read, `useUIActorRef` to send.
- `client/lib/socket.ts` is the one socket. `client/lib/actors.ts` has the three requests that wait for a reply.
- `client/components/game/` is the lobby, table and results, starting at `GameUI`. Beside it, `cards/` draws cards, `modals/` has the create, join and invite forms, and `ui/` the shared controls.

Components animate with `motion/react`, dialogs and tooltips with CSS classes from `tw-animate-css`. Cards on the table do not use it. `client/components/cards/CardStage.tsx` notes where every card is before and after an update and flies the ones that moved, on paths from `client/lib/card-paths.ts` that keep two trading cards apart. Card and seat sizes come from the `.table-sizes` block in `client/app/globals.css`.

The deck is drawn in `client/components/cards/CardArt.tsx`, and the lobby, home page, rules and footer all use it. One red (`--accent`) does the backs, the red suits and the main button, and everything else is grey. Cards lie straight in their slots. An angle that travelled with a face-down card would let players follow it.

Controls float in one material, the `.bubble` class. `client/components/ui/Bubble.tsx` springs a bubble to the size of what is in it. The action bar is one bubble that stays on screen and holds the hint, the buttons and the clock, and `ActionBarComponent.tsx` swaps what is inside when the question changes. While a move is in flight it keeps showing the question it was sent from.

## 2. One move, from click to every screen

```mermaid
sequenceDiagram
    participant C as Component
    participant U as uiMachine
    participant E as UIMachineEffects
    participant S as index.ts
    participant G as gameMachine
    C->>U: DRAW_FROM_DECK
    U->>E: EMIT_TO_SOCKET
    E->>S: PLAYER_ACTION
    S->>G: DRAW_FROM_DECK, with the player's id
    G->>S: BROADCAST_GAME_STATE
    S->>E: GAME_STATE_UPDATE, one view per connected player
    E->>U: CLIENT_GAME_STATE_UPDATED
    U->>C: selectors re-render
```

- If the socket is down, the move is not sent, because Socket.IO would deliver it late, ahead of the rejoin. The player sees a toast.
- The server takes the player's id from the socket's session, never from the message. It forwards only the types in `PlayerActionType`, so a client cannot send an internal event such as `PLAYER_DISCONNECTED`.
- An accepted move ends in a broadcast. A refused one changes nothing, so the server sends that player their current view again. A client with no answer after `ACTION_ANSWER_TIMEOUT_MS` assumes the connection is dead and rejoins.

Chat is sent as a `PLAYER_ACTION` too, and reaches the whole room as `NEW_CHAT_MESSAGE`.

## 3. Create, join and rejoin

These are requests with a Socket.IO ack.

**Create.** `CREATE_GAME` makes a lobby code, a player id and a new actor, and seats the creator. The ack carries those two, a reconnect token and the first view. The client saves the code, id and token as `playerSession`, in both `sessionStorage` and `localStorage`, and goes to `/game/<code>`.

**Join.** `JOIN_GAME` gets the same reply. It is refused when the table is full or the game has started. An invite link opened without a saved session shows `RejoinModal`, which asks for a name first.

**Rejoin.** `ATTEMPT_REJOIN` runs when a game page loads with a saved session for that code, and when the connection comes back during a game. The token proves ownership. An id cannot, because every player's id is in every broadcast. The server points the seat at the new socket and acks with the player's view and the full log. If the game or seat is not found, the client clears `playerSession` and goes to the landing page. Any other failure is retried, with a growing wait.

If another open window holds the seat, that window is sent `SEAT_CLAIMED_ELSEWHERE`, stops following the game, and offers to take the seat back.

## 4. The server machine

The stages are `WAITING_FOR_PLAYERS`, `DEALING`, `INITIAL_PEEK`, `PLAYING`, `FINAL_TURNS`, `SCORING` and `GAMEOVER`. `PLAY_AGAIN` goes from the last back to `DEALING`.

`PLAYING` becomes `FINAL_TURNS` when somebody calls Check or matches away their last card. Either goes straight to `SCORING` when there is nothing left to draw, and `PLAYING` also does when fewer than two players are still active.

Both share one turn, `baseTurnStateNode`: draw, discard, the matching window, then any abilities, last in first out. Clients see it as `turnPhase`.

Before changing it:

- Clients are sent `context.gameStage`, not the machine's own state. A match that empties a hand sets it to `FINAL_TURNS` while the turn is still finishing inside `PLAYING`.
- Reconnecting never re-enters a state, because that would restart the turn.
- The machine never finishes by itself. `index.ts` removes a game when the last player leaves the lobby, when two sweeps in a row find nobody connected, or when the machine throws.

## 5. The client machine

`initializing` reads the URL and saved session, then goes to `outOfGame` (landing page, creating, joining) or `inGame`.

Inside `inGame`, each new view passes through `routing`, which picks `lobby`, `dealing`, `initialPeek`, `playing`, `finalTurns`, `scoring` or `gameover` from the server's stage. `ability` opens while the local player has one to resolve. It and `joiningGame` take new views themselves. The rest are about the connection: `promptToJoin`, `disconnected`, `reconnecting`, `seatClaimedElsewhere`, `recoveryFailed` and `leaving`.

The client alone tracks which peeked cards are still face up (`visibleCards`) and which targets are picked for an ability. A broadcast carries only the recent end of the log and chat, and the client appends by id. Play Again raises `roundEpoch`, which tells the client to drop the old log. Chat stays.

Sounds and stamps are not events. `useGameSounds` and the stamp components work them out from what changed between two views.

## 6. What each player is sent

- A face-down card is its id and nothing else, for everybody including its owner, until `SCORING`.
- A card drawn from the deck shows its face only to the player who drew it. One taken from the discard pile is visible to all while it is held.
- The deck is a count and the id of its top card. Discards shuffled back in get new ids from `rebuildDeck`, because everybody saw the old ones.
- `publicPeek`, `publicSwap` and `publicPenalty` carry positions, never faces.

A peeked face travels outside the view, to one player: `INITIAL_PEEK_INFO` for the opening peek, `ABILITY_PEEK_RESULT` for an ability. `SEAT_CLAIMED_ELSEWHERE` and the rate limit's `ERROR_MESSAGE` also go to one socket.

The log in a rejoin reply skips the filter that keeps a `private` entry to its owner. None are written today. Filter the reply before writing one.

Run `npm run check:hidden` after any change here.

## 7. Timers

The server owns every timer that changes the game, and reads the lengths from its environment once, at startup.

| Setting                         | What it times              | When it runs out                                                             |
| ------------------------------- | -------------------------- | ---------------------------------------------------------------------------- |
| `TURN_TIMER_MS`                 | getting ready for the peek | the peek starts anyway                                                       |
|                                 | drawing                    | a card is drawn from the deck                                                |
|                                 | discarding                 | a deck draw is discarded, a discard pile draw is swapped with the first card |
|                                 | an ability                 | the ability is lost                                                          |
| `PEEK_DURATION_MS`              | the opening peek           | the first turn starts                                                        |
| `MATCHING_STAGE_DURATION_MS`    | the matching window        | the window closes                                                            |
| `ABILITY_PEEK_VIEW_DURATION_MS` | looking at peeked cards    | the ability moves on to its swap                                             |
| `SCORING_DURATION_MS`           | the scores                 | Play Again is accepted                                                       |

The view carries `turnDeadline`, and `serverNow` to correct for the client's clock.

The client has its own copies of the two peek lengths, in `uiMachine.ts` and again in `ActionController.tsx`. Change them on the server alone and the cards still stay face up for the client's length.

## 8. Leaving and dropping

**In the lobby**, leaving gives up the seat at once. A dropped player keeps it for up to `LOBBY_DISCONNECT_TIMEOUT_MS`.

**Once the game has started**, nobody is removed from `players`. Leaving and dropping both mark the seat disconnected, and the table does not pause. When the missing player has to act, their ordinary window runs. If they are still away when it ends, `forfeitAwayPlayer` freezes their hand for the round. It is shown and scored, but cannot win or add to the series totals. A player who comes back after that watches until the next round, which takes in every connected seat.

**The host seat** follows whoever is present, because only the host can start a round, and only with at least two players connected. A host who leaves hands it on at once: their client deletes the token, so they cannot come back. A host who drops keeps it for `HOST_DISCONNECT_GRACE_MS`, unless they forfeit first. Then it goes to the first connected player still in the round, or failing that to anyone connected. If nobody is there to take it, the first player back does. A host who returns after the handoff is an ordinary player.

## 9. Limits, origins and failures

- In production `allowRequest` refuses any `Origin` not in `CORS_ORIGIN`, and the server will not start without that list. It is not authentication: anything but a browser can send any origin.
- Create, join and rejoin are limited by IP address, moves and chat by seat. Running games and message size are capped. The settings are in `server/.env.example`.
- An exception inside `gameMachine` stops it for good. The server tells the room with `ERROR_MESSAGE` and removes the game.
- Guards read a move's payload directly, so a missing one would throw. A new move with a payload has to be added to `ACTIONS_REQUIRING_PAYLOAD`, which `index.ts` checks first.

## 10. How it is tested

`npm run verify` is the whole gate. The required CI job runs it, then starts the built server and asks for `/health`.

`npm test`, part of `verify`, runs the game checks in `scripts/check-*.mjs` against the compiled server. Most drive a real `gameMachine`, some a real server over sockets. Three are broader:

- `scripts/check-random-play.mjs` plays seeded random games, with players dropping and returning, against the rules in `scripts/lib/invariants.mjs`.
- `scripts/check-multiplayer-game.mjs` plays a whole game over sockets with several clients.
- `scripts/check-illegal-moves.mjs` sends forbidden moves and expects each to be refused.

`npm run probe` plays in a real browser and reports whether each view fits and every control can be reached. It sits outside the workspaces, so a deploy never installs a browser. CI runs it as the Browser probe job, which is not required to merge.

The client has one check beyond that, `scripts/check-invite-prompt-drop.mjs`, which runs the real `uiMachine` against a real server. [#57](https://github.com/vroslmend/check-the-card-game-v2/issues/57) tracks what is left.

## 11. Where the two halves run

The client deploys to Vercel and the server to Render, separately, both from `main`. There is no staging environment. They are joined only by URL: the client reads `NEXT_PUBLIC_WEBSOCKET_URL` and falls back to `http://localhost:8000`, where `npm run dev` puts the server.

Nothing makes the two agree on a version, so after a merge a new client can be talking to an old server for a while ([#132](https://github.com/vroslmend/check-the-card-game-v2/issues/132)).

A server restart loses every game, seat and token. For the same reason there can only be one server process ([#131](https://github.com/vroslmend/check-the-card-game-v2/issues/131)). Render also stops the server when it is idle, so every page, the landing page included, opens the socket to wake it early.
