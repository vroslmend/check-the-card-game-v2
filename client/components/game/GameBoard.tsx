"use client";

import { useEffect, useState } from "react";
import {
  useUISelector,
  useUIActorRef,
  type UIMachineSnapshot,
} from "@/context/GameUIContext";
import { TableArea } from "./TableArea";
import PlayerHandStrip from "./PlayerHandStrip";
import { GameStage, PlayerActionType, type Player } from "shared-types";
import { cn } from "@/lib/utils";
import { ActionController } from "./ActionController";
import ActionBarComponent from "./ActionBarComponent";
import { TableLight } from "./TableLight";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { RoundSummary } from "./RoundSummary";
import { GameHeader } from "./GameHeader";
import { CardStage } from "../cards/CardStage";
import SidePanel from "@/components/layout/SidePanel";
import LoadingOrError from "@/components/layout/LoadingOrError";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useCheckMoment, CheckStamp } from "./CheckMoment";
import { usePenaltyMoment, PenaltyStamp } from "./PenaltyMoment";
import { useAbilityMoment, AbilityStamp } from "./AbilityMoment";
import { useMatchMoment, MatchStamp } from "./MatchMoment";
import { GameEventCaption } from "./GameEventCaption";

const SEAT = "flex w-[var(--seat)] shrink-0 justify-center";

const selectIsDisconnected = (state: UIMachineSnapshot) =>
  state.matches({ inGame: "disconnected" });
const selectIsReconnecting = (state: UIMachineSnapshot) =>
  state.matches({ inGame: "reconnecting" });

const selectGameBoardProps = (state: UIMachineSnapshot) => {
  const { currentGameState: gameState, localPlayerId } = state.context;
  const playerWithPendingCard = Object.values(gameState?.players ?? {}).find(
    (p) => p.pendingDrawnCard,
  );

  return {
    gameState: gameState,
    localPlayerId: localPlayerId,
    playerWithPendingCard: playerWithPendingCard,
    isMyTurn: gameState?.currentPlayerId === localPlayerId,
    localPlayerForfeited:
      !!localPlayerId && !!gameState?.players[localPlayerId]?.forfeited,
  };
};

const selectGameEndProps = (state: UIMachineSnapshot) => {
  const gameState = state.context.currentGameState;
  const fallbackWinner = gameState?.winnerId ? [gameState.winnerId] : [];
  return {
    gameStage: gameState?.gameStage,
    players: Object.values(gameState?.players ?? {}),
    winnerIds: gameState?.gameover?.winnerIds ?? fallbackWinner,
  };
};

const ConnectionStatusBanner = () => {
  const isDisconnected = useUISelector(selectIsDisconnected);
  const isReconnecting = useUISelector(selectIsReconnecting);
  if (!isDisconnected && !isReconnecting) return null;
  return (
    <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-accent text-accent-ink px-4 py-2 rounded-pill z-50">
      {isReconnecting ? "Reconnecting..." : "Connection Lost"}
    </div>
  );
};

const GameStateError = ({
  hasPlayers,
  hasGameState,
}: {
  hasPlayers: boolean | undefined;
  hasGameState: boolean;
}) => {
  if (hasPlayers || !hasGameState) return null;
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-ink/50 z-50">
      <div className="bg-surface text-ink p-4 rounded-card border border-hairline shadow-lg">
        <h3 className="font-bold">Game State Error</h3>
        <p className="text-ink-muted">
          Could not load player data. Please refresh the page.
        </p>
      </div>
    </div>
  );
};

// Shown to a player who is out for this round after timing out or sitting out
// the deal while disconnected. Dismissible so they can spectate instead.
const ForfeitNotice = ({ onLeave }: { onLeave: () => void }) => {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-ground/80 p-4">
      <div className="flex max-w-sm flex-col bubble items-center gap-4 rounded-[1.75rem] p-8 text-center">
        <h3 className="text-2xl font-extrabold text-ink">
          You are sitting out this round
        </h3>
        <p className="text-sm text-ink-muted">
          You were away when this round needed you. You can keep watching, or
          head home. Once connected, you will be dealt back in when the next
          round starts.
        </p>
        <button
          onClick={onLeave}
          className="rounded-full action-key px-6 py-2.5 text-sm font-bold text-accent-ink"
        >
          Back to Home
        </button>
        <button
          onClick={() => setDismissed(true)}
          className="text-xs font-semibold text-ink-muted underline underline-offset-4 hover:text-ink"
        >
          Keep watching
        </button>
      </div>
    </div>
  );
};

export function GameBoard({ dealOnMount = false }: { dealOnMount?: boolean }) {
  const { send } = useUIActorRef();
  const {
    gameState,
    localPlayerId,
    playerWithPendingCard,
    isMyTurn,
    localPlayerForfeited,
  } = useUISelector(selectGameBoardProps);
  const { gameStage, players, winnerIds } = useUISelector(selectGameEndProps);
  const checkMoment = useCheckMoment();
  const penaltyMoment = usePenaltyMoment();
  const abilityMoment = useAbilityMoment();
  const matchMoment = useMatchMoment();
  const reducedMotion = useReducedMotion();
  const wide = useMediaQuery("(min-width: 640px)");

  // The round-ending broadcast both moves the last card and flips the stage:
  // mounting the end sheet immediately buries a flight ~0.3s into its 0.65s
  // travel (the owner's "abrupt end"). Hold the sheet until the table has
  // visibly settled. GAMEOVER can also arrive directly (forfeit path).
  const isEndStage =
    gameStage === GameStage.SCORING || gameStage === GameStage.GAMEOVER;
  const [tableSettled, setTableSettled] = useState(false);
  useEffect(() => {
    if (!isEndStage) {
      setTableSettled(false);
      return;
    }
    if (reducedMotion) {
      setTableSettled(true);
      return;
    }
    const t = setTimeout(() => setTableSettled(true), 1100);
    return () => clearTimeout(t);
  }, [isEndStage, reducedMotion]);
  const endScene = isEndStage && tableSettled;

  if (!localPlayerId || !gameState) {
    return <LoadingOrError message="Finding your table" />;
  }

  const isDealing = gameState.gameStage === GameStage.DEALING;

  // The deal has not reached the hands yet: show the empty slots it will fill.
  const handOf = (p: Player) => (isDealing ? p.hand.map(() => null) : p.hand);

  const drawnCardData = playerWithPendingCard?.pendingDrawnCard?.card;

  // Seat opponents in turn order starting just after the local player, so the
  // band reads the way the table plays (your left, going clockwise). Falls
  // back to object order before turnOrder is populated.
  const seatOrder =
    gameState.turnOrder && gameState.turnOrder.length > 0
      ? gameState.turnOrder
      : Object.keys(gameState.players);
  const localSeatPos = seatOrder.indexOf(localPlayerId);
  const rotatedIds =
    localSeatPos >= 0
      ? [
          ...seatOrder.slice(localSeatPos + 1),
          ...seatOrder.slice(0, localSeatPos),
        ]
      : seatOrder;
  const opponentPlayers = rotatedIds
    .map((id) => gameState.players[id])
    .filter((p): p is NonNullable<typeof p> => !!p && p.id !== localPlayerId);

  // How the seats across the table are laid out. globals.css works out every
  // card size from these and from the room the board really has.
  const bandSeats = opponentPlayers.length + (endScene ? 1 : 0);
  const perRow =
    wide || bandSeats <= 3 ? Math.max(1, bandSeats) : bandSeats === 4 ? 2 : 3;
  const localPlayerData = gameState.players[localPlayerId];
  const tableShape = {
    "--per-row": perRow,
    "--rows": Math.ceil(bandSeats / perRow) || 1,
    "--smaller": bandSeats <= 1 ? 0.7 : 0.64,
    "--own-columns": Math.max(
      2,
      Math.ceil((localPlayerData?.hand.length ?? 0) / 2),
    ),
  } as React.CSSProperties;

  // Everybody during the deal and the opening look, the winner at the end, and
  // otherwise whoever is playing.
  const litSeats = endScene
    ? (winnerIds ?? [])
    : gameState.gameStage === GameStage.PLAYING ||
        gameState.gameStage === GameStage.FINAL_TURNS
      ? [gameState.currentPlayerId ?? ""]
      : [];

  const handlePlayAgain = () => {
    send({ type: PlayerActionType.PLAY_AGAIN });
  };

  const handleRequestPlayAgain = () => {
    send({ type: PlayerActionType.REQUEST_PLAY_AGAIN });
  };

  return (
    <div className="has-bar relative h-screen w-full bg-[hsl(var(--table))] flex flex-col overflow-hidden @container font-game">
      <GameHeader />
      {/* CHECK's recede is momentary and returns to identity. A HELD scale
          here (the R12 end-of-round recede) made every layout-projected card
          under it fight the projection system on Gecko — the board bounced
          up and down indefinitely. The end scene now makes room with real
          layout (row order + hidden rows) instead of a transform. */}
      <motion.div
        className="relative flex min-h-0 flex-1 flex-col"
        animate={{ scale: checkMoment && !reducedMotion ? 0.92 : 1 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
        style={{ transformOrigin: "center" }}
      >
        <ConnectionStatusBanner />
        {localPlayerForfeited && !isEndStage && (
          <ForfeitNotice onLeave={() => send({ type: "LEAVE_GAME" })} />
        )}
        <GameStateError
          hasPlayers={opponentPlayers.length > 0}
          hasGameState={!!gameState}
        />

        <ActionController>
          <CardStage
            className="table-room relative min-h-0 flex-1"
            dealOnMount={dealOnMount}
            reducedMotion={!!reducedMotion}
          >
            <TableLight seats={litSeats} />
            {/* Five rows: caption, the seats across the table, the piles, your
                own hand, the action bar. At the reveal your hand moves up into
                the band, and the piles and the bar give their rows to the
                results panel. */}
            <div
              className="table-sizes grid h-full grid-rows-[auto_auto_minmax(0,1fr)_auto_auto]"
              data-end={endScene || undefined}
              style={tableShape}
            >
              {!endScene && <GameEventCaption />}
              <div
                className={cn(
                  "flex w-full flex-wrap justify-center gap-y-2 px-3 pt-0.5 cramped:pt-2.5 tiny:gap-y-1 tiny:pt-1.5",
                  // Centred in the half the results leave free.
                  endScene && "order-1 min-h-[var(--free)] content-center py-0",
                )}
              >
                {opponentPlayers.map((op, i) => (
                  // Equal seats, so a hand that grows by a penalty card makes
                  // room inside its own and moves nobody else's.
                  <div key={op.id} className={SEAT}>
                    <PlayerHandStrip
                      player={{ ...op, hand: handOf(op) }}
                      isLocalPlayer={false}
                      isCurrentTurn={gameState.currentPlayerId === op.id}
                      tableIndex={i}
                      inBand
                    />
                  </div>
                ))}
                {endScene && localPlayerData && (
                  <div className={SEAT}>
                    <PlayerHandStrip
                      player={localPlayerData}
                      isLocalPlayer
                      isCurrentTurn={false}
                      tableIndex={opponentPlayers.length}
                      inBand
                    />
                  </div>
                )}
                {bandSeats === 0 && (
                  <p className="font-game text-ink-muted">
                    Waiting for opponents...
                  </p>
                )}
              </div>

              <div
                className={cn(
                  "flex min-h-0 items-center justify-center transition-opacity duration-300",
                  // The piles would only peek out from behind the results.
                  endScene && "order-3 opacity-0",
                )}
              >
                <TableArea drawnCard={drawnCardData} />
              </div>

              <div
                className={cn(
                  "flex justify-center sideways:pb-3",
                  endScene && "order-2",
                )}
              >
                {!endScene && localPlayerData && (
                  <PlayerHandStrip
                    player={{
                      ...localPlayerData,
                      hand: handOf(localPlayerData),
                    }}
                    isLocalPlayer
                    isCurrentTurn={isMyTurn}
                    tableIndex={opponentPlayers.length}
                  />
                )}
              </div>

              {/* Fixed height, so changing buttons and words never move the
                  table above them. */}
              {!endScene && (
                <div className="flex h-28 items-center justify-center max-sm:h-[7.25rem] tiny:h-[5.25rem] sideways:absolute sideways:bottom-3 sideways:left-[calc(50%+var(--own)*var(--own-columns)/2+1.75rem)] sideways:right-2 sideways:h-auto sideways:justify-start">
                  <ActionBarComponent />
                </div>
              )}
            </div>
          </CardStage>
        </ActionController>
      </motion.div>

      <CheckStamp moment={checkMoment} />
      <PenaltyStamp moment={penaltyMoment} />
      <AbilityStamp moment={abilityMoment} />
      <MatchStamp moment={matchMoment} />

      <AnimatePresence>
        {endScene && (
          <RoundSummary
            players={players}
            winnerIds={winnerIds}
            localPlayerId={localPlayerId}
            playerWins={gameState.playerWins ?? {}}
            playerTotals={gameState.playerTotals ?? {}}
            rematchVotes={gameState.rematchVotes ?? []}
            scoring={gameStage === GameStage.SCORING}
            onPlayAgain={handlePlayAgain}
            onRequestPlayAgain={handleRequestPlayAgain}
            onLeave={() => send({ type: "LEAVE_GAME" })}
            onToggleChat={() => send({ type: "TOGGLE_SIDE_PANEL" })}
          />
        )}
      </AnimatePresence>

      {/* Root level, painted last: never inside the (transformable) board
          container — a scaled ancestor shrank it off the right edge — and
          always above the results panel, so post-game chat stays usable. */}
      <SidePanel />
    </div>
  );
}
