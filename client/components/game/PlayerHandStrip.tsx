import React from "react";
import {
  useUISelector,
  useUIActorRef,
  type UIMachineSnapshot,
} from "@/context/GameUIContext";
import {
  type Player,
  TurnPhase,
  PlayerActionType,
  PlayerStatus,
  GameStage,
} from "shared-types";
import PlayerHand from "./PlayerHand";
import { cn } from "@/lib/utils";
import { useActionController } from "./ActionController";
import {
  Ban,
  Check,
  Equal,
  Eye,
  Flag,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";

interface PlayerHandStripProps {
  player: Player;
  isLocalPlayer: boolean;
  isCurrentTurn: boolean;
  /** Position around the table; staggers the end-of-round reveal and the
   *  deal ripple. */
  tableIndex: number;
  /** Sits in the row across the table rather than in front of you. */
  inBand?: boolean;
}

const selectStripContext = (state: UIMachineSnapshot) => {
  const {
    currentGameState,
    currentAbilityContext,
    localPlayerId,
    hasPassedMatch,
  } = state.context;
  const turnPhase = currentGameState?.turnPhase;
  const isMyTurn = currentGameState?.currentPlayerId === localPlayerId;

  const canSwap = isMyTurn && turnPhase === TurnPhase.DISCARD;

  const canParticipateInMatch =
    !!currentGameState?.matchingOpportunity?.remainingPlayerIDs.includes(
      localPlayerId!,
    );
  const canMatch = canParticipateInMatch && !hasPassedMatch;

  const isTargetableForAbility = !!currentAbilityContext;

  // The bottom-two faces only reveal once the peek window opens (all players
  // ready, or the ready-stall timeout forced it). Locally detectable: our own
  // initial-peek cards are in visibleCards exactly for that window.
  const initialPeekWindowActive =
    currentGameState?.gameStage === GameStage.INITIAL_PEEK &&
    state.context.visibleCards.some((vc) => vc.source === "initial-peek");

  return {
    canSwap,
    canMatch,
    isTargetableForAbility,
    initialPeekWindowActive,
    gameStage: currentGameState?.gameStage ?? null,
    matchingPlayerIds:
      currentGameState?.matchingOpportunity?.remainingPlayerIDs ?? null,
    publicPeekerId: currentGameState?.publicPeek?.peekerId ?? null,
  };
};

const SeatName = ({
  player,
  isCurrentTurn,
  gameStage,
  isInMatchingWindow,
  isPeekingCards,
  isInitialPeekWindow,
}: {
  player: Player;
  isCurrentTurn: boolean;
  gameStage: GameStage | null;
  isInMatchingWindow: boolean;
  isPeekingCards: boolean;
  isInitialPeekWindow: boolean;
}) => {
  const isEnd =
    gameStage === GameStage.SCORING || gameStage === GameStage.GAMEOVER;
  const isPeekStage = gameStage === GameStage.INITIAL_PEEK;

  // An icon only when there is something to say. Waiting is the normal state
  // of everyone but one player, and an icon for it on every seat is noise.
  const getStatus = (): { Icon: LucideIcon; text: string } | null => {
    if (!player.isConnected) return { Icon: WifiOff, text: "Disconnected" };
    if (player.status === PlayerStatus.DISQUALIFIED)
      return { Icon: Ban, text: "Disqualified" };
    if (isEnd) return null;
    if (isPeekingCards || (isPeekStage && isInitialPeekWindow))
      return { Icon: Eye, text: "Looking at cards" };
    if (isInMatchingWindow) return { Icon: Equal, text: "Can still match" };
    if (player.hasCalledCheck) return { Icon: Flag, text: "Called Check" };
    if (isPeekStage && player.isReady) return { Icon: Check, text: "Ready" };
    return null;
  };

  const status = getStatus();
  // A new round names its first player before anybody has looked.
  const playing = isCurrentTurn && !isPeekStage;
  const lit = isCurrentTurn || isEnd || isPeekStage;

  return (
    // The name alone is what is centred over the hand. The dot and the icon
    // hang off its two ends, so neither can push it or the cards sideways.
    <div className="relative flex h-5 max-w-[calc(var(--seat)-3rem)] items-center font-game text-[0.9375rem] font-extrabold tiny:text-sm">
      <span
        aria-hidden
        className={cn(
          "absolute right-full mr-2 h-2 w-2 rounded-full bg-accent transition-transform duration-300",
          !playing && "scale-0",
        )}
      />
      <span
        className={cn(
          "truncate transition-colors duration-300",
          lit ? "text-ink" : "text-ink-muted",
          player.status === PlayerStatus.DISQUALIFIED &&
            "text-ink-muted line-through",
        )}
      >
        {player.name}
      </span>
      {playing && <span className="sr-only">, playing now</span>}
      {status && (
        <status.Icon
          className="absolute left-full ml-1.5 h-3.5 w-3.5 text-ink-muted"
          strokeWidth={2.5}
          aria-label={status.text}
        />
      )}
    </div>
  );
};

/** One quiet settle when a player is disqualified: the strip dips 3px and
 *  returns while the locked dim lands. One register below PENALTY. */
const useDisqualifiedBeat = (status: PlayerStatus): boolean => {
  const [beat, setBeat] = React.useState(false);
  const prevRef = React.useRef<PlayerStatus | null>(null);
  const initializedRef = React.useRef(false);
  React.useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      prevRef.current = status;
      return;
    }
    const wasDq = prevRef.current === PlayerStatus.DISQUALIFIED;
    prevRef.current = status;
    if (status === PlayerStatus.DISQUALIFIED && !wasDq) {
      setBeat(true);
      const t = setTimeout(() => setBeat(false), 350);
      return () => clearTimeout(t);
    }
  }, [status]);
  return beat;
};

export const PlayerHandStrip: React.FC<PlayerHandStripProps> = ({
  player,
  isLocalPlayer,
  isCurrentTurn,
  tableIndex,
  inBand = false,
}) => {
  const {
    canSwap,
    canMatch,
    isTargetableForAbility,
    initialPeekWindowActive,
    gameStage,
    matchingPlayerIds,
    publicPeekerId,
  } = useUISelector(selectStripContext);

  const { send } = useUIActorRef();
  const { setMatchAttempt, matchAttempt } = useActionController();
  const dqBeat = useDisqualifiedBeat(player.status);

  const handleCardClick = (cardIndex: number) => {
    if (isLocalPlayer && canMatch) {
      setMatchAttempt({ cardIndex });
      return;
    }

    if (isTargetableForAbility) {
      send({
        type: "PLAYER_SLOT_CLICKED_FOR_ABILITY",
        playerId: player.id,
        cardIndex,
      });
      return;
    }

    if (isLocalPlayer) {
      if (canSwap) {
        send({
          type: PlayerActionType.SWAP_AND_DISCARD,
          payload: { handCardIndex: cardIndex },
        });
        return;
      }
    }
  };

  const canInteract =
    !player.isLocked &&
    (isTargetableForAbility || (isLocalPlayer && (canSwap || canMatch)));

  return (
    <motion.div
      transition={{ duration: 0.35, ease: "easeInOut" }}
      animate={dqBeat ? { y: [0, 3, 0] } : { y: 0 }}
      data-seat={player.id}
      className="flex flex-col items-center gap-2 tiny:gap-1"
    >
      <SeatName
        player={player}
        isCurrentTurn={isCurrentTurn}
        gameStage={gameStage}
        isInMatchingWindow={!!matchingPlayerIds?.includes(player.id)}
        isPeekingCards={publicPeekerId === player.id}
        isInitialPeekWindow={initialPeekWindowActive}
      />
      <PlayerHand
        player={player}
        isLocalPlayer={isLocalPlayer}
        onCardClick={handleCardClick}
        canInteract={canInteract}
        isLocked={player.isLocked}
        tableIndex={tableIndex}
        selectedCardIndex={
          isLocalPlayer && canMatch ? matchAttempt?.cardIndex : undefined
        }
        inBand={inBand}
      />
    </motion.div>
  );
};

export default PlayerHandStrip;
