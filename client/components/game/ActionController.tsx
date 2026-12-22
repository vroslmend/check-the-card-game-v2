"use client";

import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import {
  useUISelector,
  useUIActorRef,
  type UIMachineSnapshot,
} from "@/context/GameUIContext";
import {
  GameStage,
  TurnPhase,
  PlayerActionType,
  CardRank,
  Suit,
  type Card,
} from "shared-types";
import type { Action } from "./ActionBarComponent";
import { HOLD_MS } from "./ActionButton";
import {
  createDrawDeckAction,
  createDrawDiscardAction,
  createCallCheckAction,
  createDiscardDrawnCardAction,
  createPassMatchAction,
  createAttemptMatchAction,
  createConfirmAbilityAction,
  createSkipAbilityAction,
  createReadyForPeekAction,
} from "./ActionFactories";
import { isDrawnCard } from "@/lib/types";
import { play } from "@/lib/sounds";

const MATCHING_STAGE_DURATION_MS = 5000;
// Must match the server's PEEK_DURATION_MS / ABILITY_PEEK_VIEW_DURATION_MS.
const INITIAL_PEEK_DURATION_MS = 10000;
const ABILITY_PEEK_DURATION_MS = 5000;

const RANK_NAMES: Partial<Record<CardRank, string>> = {
  [CardRank.Ace]: "Ace",
  [CardRank.Ten]: "10",
  [CardRank.Jack]: "Jack",
  [CardRank.Queen]: "Queen",
  [CardRank.King]: "King",
};
const rankText = (rank: CardRank): string => RANK_NAMES[rank] ?? rank;

const SUIT_SYMBOLS: Record<Suit, string> = {
  [Suit.Hearts]: "♥",
  [Suit.Diamonds]: "♦",
  [Suit.Clubs]: "♣",
  [Suit.Spades]: "♠",
};
const cardText = (card: Card) =>
  `${card.rank === CardRank.Ten ? "10" : card.rank}${SUIT_SYMBOLS[card.suit]}`;

type ActionControllerContextType = {
  matchAttempt: { cardIndex: number } | null;
  setMatchAttempt: React.Dispatch<
    React.SetStateAction<{ cardIndex: number } | null>
  >;
  getActions: () => Action[];
  getPromptText: () => string | null;
  /** Deadline of the active timed peek (initial or ability), for countdown UI. */
  getTimedIndicator: () => { expireAt: number; durationMs: number } | null;
};

export const ActionControllerContext =
  createContext<ActionControllerContextType | null>(null);

const selectActionControllerProps = (state: UIMachineSnapshot) => {
  const {
    localPlayerId,
    currentGameState,
    currentAbilityContext,
    hasPassedMatch,
  } = state.context;

  // Latest peek deadline (initial peek or ability peek) as primitives so the
  // selector result stays shallow-comparable.
  let peekExpireAt: number | null = null;
  let peekDurationMs = 0;
  for (const vc of state.context.visibleCards) {
    if (vc.expireAt && (peekExpireAt === null || vc.expireAt > peekExpireAt)) {
      peekExpireAt = vc.expireAt;
      peekDurationMs =
        vc.source === "initial-peek"
          ? INITIAL_PEEK_DURATION_MS
          : ABILITY_PEEK_DURATION_MS;
    }
  }

  if (!currentGameState || !localPlayerId) {
    return {
      localPlayer: null,
      isMyTurn: false,
      gameStage: null,
      turnPhase: null,
      matchingOpportunity: null,
      abilityContext: null,
      isAbilityPlayer: false,
      canDrawFromDiscard: false,
      topDiscardText: "",
      topDiscardRank: "",
      currentPlayerName: null as string | null,
      hasPassedMatch: false,
      isAbilitySelecting: false,
      decidingPlayerName: null as string | null,
      peekExpireAt: null as number | null,
      peekDurationMs: 0,
      turnDeadline: null as number | null,
      turnTimerMs: 0,
      serverClockOffset: 0,
      serverNow: 0,
      lastStateReceivedAt: 0,
      isSidePanelOpen: false,
      hasModal: false,
    };
  }

  const localPlayer = currentGameState.players[localPlayerId];
  const isMyTurn = currentGameState.currentPlayerId === localPlayerId;
  // Another player holding a drawn card = the "deciding" window spectators
  // see; a primitive string keeps the selector shallow-comparable.
  const decidingPlayerName =
    Object.values(currentGameState.players).find(
      (p) => p.pendingDrawnCard && p.id !== localPlayerId,
    )?.name ?? null;
  const topDiscardCard = currentGameState.discardPile.at(-1);
  const isSpecialCard =
    !!topDiscardCard &&
    [CardRank.King, CardRank.Queen, CardRank.Jack].includes(
      topDiscardCard.rank,
    );

  const isViewingPeek = state.matches({
    inGame: { ability: { resolving: "viewingPeek" } },
  });

  const isAbilitySelecting =
    !!currentAbilityContext &&
    currentAbilityContext.playerId === localPlayerId &&
    currentGameState.turnPhase === TurnPhase.ABILITY &&
    ["peeking", "swapping"].includes(currentAbilityContext?.stage ?? "") &&
    !isViewingPeek;

  return {
    localPlayer,
    isMyTurn,
    gameStage: currentGameState.gameStage,
    turnPhase: currentGameState.turnPhase,
    matchingOpportunity: currentGameState.matchingOpportunity,
    abilityContext: currentAbilityContext,
    isAbilityPlayer: currentAbilityContext?.playerId === localPlayerId,
    canDrawFromDiscard:
      isMyTurn &&
      !localPlayer?.pendingDrawnCard &&
      !!topDiscardCard &&
      !isSpecialCard &&
      !currentGameState.discardPileIsSealed &&
      !currentGameState.discardTopIsLocked,
    topDiscardText: topDiscardCard ? cardText(topDiscardCard) : "",
    topDiscardRank: topDiscardCard ? rankText(topDiscardCard.rank) : "",
    currentPlayerName:
      currentGameState.players[currentGameState.currentPlayerId ?? ""]?.name ??
      null,
    hasPassedMatch,
    isAbilitySelecting,
    decidingPlayerName,
    peekExpireAt,
    peekDurationMs,
    turnDeadline: currentGameState.turnDeadline,
    turnTimerMs: currentGameState.turnTimerMs,
    serverClockOffset: state.context.serverClockOffset,
    serverNow: currentGameState.serverNow,
    lastStateReceivedAt: state.context.lastStateReceivedAt,
    isSidePanelOpen: state.context.isSidePanelOpen,
    hasModal: !!state.context.modal,
  };
};

export const ActionController: React.FC<{ children?: React.ReactNode }> = ({
  children,
}) => {
  const props = useUISelector(selectActionControllerProps);

  const actorRef = useUIActorRef();
  const { send } = actorRef;

  const [matchAttempt, setMatchAttempt] = useState<{
    cardIndex: number;
  } | null>(null);
  const [isHoldingCallCheck, setIsHoldingCallCheck] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const endCallCheckHold = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setIsHoldingCallCheck(false);
  }, []);

  useEffect(() => {
    setMatchAttempt(null);
    endCallCheckHold();
    return endCallCheckHold;
  }, [props.gameStage, props.isMyTurn, endCallCheckHold]);

  const sendEvent = send;

  // The pointer and the Space key drive the same hold. The button fills in CSS
  // over the same second, so nothing here renders while it is held.
  const beginCallCheckHold = useCallback(() => {
    if (!props.isMyTurn || holdTimer.current) return;
    setIsHoldingCallCheck(true);
    holdTimer.current = setTimeout(() => {
      endCallCheckHold();
      sendEvent({ type: PlayerActionType.CALL_CHECK });
    }, HOLD_MS);
  }, [props.isMyTurn, sendEvent, endCallCheckHold]);

  const getActions = useCallback((): Action[] => {
    const {
      localPlayer,
      gameStage,
      turnPhase,
      abilityContext,
      isAbilityPlayer,
      isMyTurn,
      matchingOpportunity,
      hasPassedMatch,
      canDrawFromDiscard,
      isAbilitySelecting,
    } = props;
    const actions: Action[] = [];
    if (!localPlayer || !gameStage) return actions;

    if (
      matchingOpportunity &&
      matchingOpportunity.remainingPlayerIDs.includes(localPlayer.id) &&
      !hasPassedMatch
    ) {
      if (matchAttempt) {
        actions.push(
          createAttemptMatchAction(() => {
            sendEvent({
              type: PlayerActionType.ATTEMPT_MATCH,
              payload: { handCardIndex: matchAttempt.cardIndex },
            });
            setMatchAttempt(null);
          }),
        );
      }
      actions.push(
        createPassMatchAction(() =>
          sendEvent({ type: PlayerActionType.PASS_ON_MATCH_ATTEMPT }),
        ),
      );
      return actions;
    }

    if (abilityContext && isAbilityPlayer && isAbilitySelecting) {
      const {
        stage,
        sourceCard,
        selectedPeekTargets,
        maxPeekTargets,
        selectedSwapTargets,
      } = abilityContext;

      if (stage === "peeking") {
        const required = maxPeekTargets ?? 0;
        const selected = selectedPeekTargets?.length ?? 0;
        // Peeking fewer cards than the ability grants is allowed: a pooled
        // King pair asks for four, and the table often holds fewer than that
        // once hands shrink and locked players are off limits. Requiring the
        // full count stranded the ability with no way to use it at all.
        const isDisabled = selected === 0;
        // Show the tally when there is more than one to take, so confirming
        // early reads as a choice rather than an accident.
        const confirmLabel =
          required > 1
            ? `Confirm Peek (${selected}/${required})`
            : "Confirm Peek";

        actions.push(
          createConfirmAbilityAction(
            () => sendEvent({ type: "CONFIRM_ABILITY_ACTION" }),
            confirmLabel,
            selected > 1 ? `Look at ${selected}` : "Look",
            isDisabled,
          ),
        );

        if (sourceCard.rank === "K" || sourceCard.rank === "Q") {
          actions.push(
            createSkipAbilityAction(() => {
              play("skip");
              sendEvent({ type: "SKIP_ABILITY_STAGE" });
            }, "Skip Peek"),
          );
        }
      } else if (stage === "swapping") {
        const required = 2;
        const selected = selectedSwapTargets?.length ?? 0;
        const isDisabled = selected !== required;

        actions.push(
          createConfirmAbilityAction(
            () => sendEvent({ type: "CONFIRM_ABILITY_ACTION" }),
            "Confirm Swap",
            "Swap",
            isDisabled,
          ),
        );
        actions.push(
          createSkipAbilityAction(() => {
            play("skip");
            sendEvent({ type: "SKIP_ABILITY_STAGE" });
          }, "Skip Swap"),
        );
      }
      return actions;
    }

    switch (gameStage) {
      case GameStage.PLAYING:
      case GameStage.FINAL_TURNS:
        if (isMyTurn) {
          const drawnCardInfo = localPlayer.pendingDrawnCard;
          if (turnPhase === TurnPhase.DRAW && !drawnCardInfo) {
            actions.push(
              createDrawDeckAction(() =>
                sendEvent({ type: PlayerActionType.DRAW_FROM_DECK }),
              ),
            );
            if (canDrawFromDiscard)
              actions.push(
                createDrawDiscardAction(
                  () => sendEvent({ type: PlayerActionType.DRAW_FROM_DISCARD }),
                  props.topDiscardText,
                ),
              );
          }

          if (isDrawnCard(drawnCardInfo) && drawnCardInfo.source === "deck") {
            actions.push(
              createDiscardDrawnCardAction(() =>
                sendEvent({ type: PlayerActionType.DISCARD_DRAWN_CARD }),
              ),
            );
          }
          if (
            turnPhase === TurnPhase.DRAW &&
            gameStage === GameStage.PLAYING &&
            !drawnCardInfo
          ) {
            actions.push(
              createCallCheckAction(
                beginCallCheckHold,
                endCallCheckHold,
                isHoldingCallCheck,
              ),
            );
          }
        }
        break;
      case GameStage.INITIAL_PEEK:
        // Only offer "Ready" while the pre-peek window is still open. Once the
        // peek has started (peekExpireAt set — all-ready or the auto-advance
        // timer fired), the server ignores a late ready, so a lingering button
        // just strands the action bar as pending. Mirrors the prompt at the
        // GameStage.INITIAL_PEEK branch of getPromptText.
        if (!localPlayer.isReady && !props.peekExpireAt) {
          actions.push(
            createReadyForPeekAction(() =>
              sendEvent({ type: PlayerActionType.DECLARE_READY_FOR_PEEK }),
            ),
          );
        }
        break;
    }
    return actions;
  }, [
    props,
    matchAttempt,
    isHoldingCallCheck,
    sendEvent,
    beginCallCheckHold,
    endCallCheckHold,
  ]);

  const getPromptText = useCallback((): string | null => {
    const {
      localPlayer,
      isMyTurn,
      decidingPlayerName,
      matchingOpportunity,
      abilityContext,
      isAbilityPlayer,
      hasPassedMatch,
      isAbilitySelecting,
    } = props;
    if (!localPlayer) return null;

    if (matchingOpportunity) {
      if (
        matchingOpportunity.remainingPlayerIDs.includes(localPlayer.id) &&
        !hasPassedMatch
      ) {
        return matchAttempt
          ? "Match it, or tap a different card"
          : `Got another ${props.topDiscardRank}? Tap it to match`;
      }
      return "Waiting for the others to match or pass";
    }
    if (abilityContext && isAbilityPlayer && isAbilitySelecting) {
      const { stage, maxPeekTargets, selectedSwapTargets } = abilityContext;
      if (stage === "peeking") {
        const most = maxPeekTargets ?? 1;
        return most > 1
          ? `Tap up to ${most} cards to look at, yours or theirs`
          : "Tap a card to look at, yours or theirs";
      }
      if (stage === "swapping") {
        const picked = selectedSwapTargets?.length ?? 0;
        if (picked === 0) return "Tap two cards to swap, yours or theirs";
        return picked === 1 ? "Tap the card to swap it with" : null;
      }
    }
    if (props.peekExpireAt && props.turnPhase === TurnPhase.ABILITY) {
      return "Remember what you see";
    }
    if (isMyTurn && isDrawnCard(localPlayer.pendingDrawnCard)) {
      const { card } = localPlayer.pendingDrawnCard;
      const drawn = "rank" in card ? rankText(card.rank) : "card";
      return localPlayer.pendingDrawnCard.source === "deck"
        ? `Tap a card to replace it, or discard the ${drawn}`
        : `Tap the card you want to replace with the ${drawn}`;
    }
    if (!isMyTurn && decidingPlayerName) {
      return `${decidingPlayerName} is choosing what to do with a card`;
    }

    if (props.gameStage === GameStage.INITIAL_PEEK) {
      // peekExpireAt is set exactly while the bottom two are face up. Before
      // that there is nothing to remember yet.
      if (props.peekExpireAt) return "Remember your bottom two";
      return localPlayer.isReady
        ? "Waiting for everyone to be ready"
        : "You get one look at your bottom two cards";
    }
    if (props.gameStage === GameStage.FINAL_TURNS) {
      if (isMyTurn) return "Your last turn";
      if (props.currentPlayerName)
        return `${props.currentPlayerName}'s last turn`;
    }
    if (!isMyTurn && props.currentPlayerName)
      return `${props.currentPlayerName}'s turn`;
    return null;
  }, [props, matchAttempt]);

  const getTimedIndicator = useCallback(() => {
    const {
      peekExpireAt,
      peekDurationMs,
      turnDeadline,
      turnTimerMs,
      matchingOpportunity,
      gameStage,
      turnPhase,
      isMyTurn,
      isAbilityPlayer,
      serverClockOffset,
    } = props;
    const now = Date.now();
    if (peekExpireAt && peekExpireAt > now) {
      return { expireAt: peekExpireAt, durationMs: peekDurationMs };
    }
    if (matchingOpportunity) {
      // Only for someone who can still match. serverNow and startTimestamp are
      // both the server's clock, so their difference is how far into the window
      // it was when it sent this, whatever this device's clock says. Count the
      // rest down from when the message arrived.
      if (
        props.hasPassedMatch ||
        !matchingOpportunity.remainingPlayerIDs.includes(
          props.localPlayer?.id ?? "",
        )
      )
        return null;
      const windowMs =
        matchingOpportunity.durationMs ?? MATCHING_STAGE_DURATION_MS;
      const startedAt = matchingOpportunity.startTimestamp ?? props.serverNow;
      const elapsed = Math.max(0, props.serverNow - startedAt);
      return {
        expireAt: (props.lastStateReceivedAt || now) + windowMs - elapsed,
        durationMs: windowMs,
      };
    }
    // Turn-timer countdown, shown only to whoever must act on it: the current
    // player during draw/discard, the ability owner during abilities, and
    // everyone during the initial peek (that deadline is shared). Spectators
    // read whose turn it is instead.
    // turnDeadline is a SERVER timestamp — convert it to this client's clock
    // so skewed devices neither hide the bar nor stretch it.
    const clientDeadline =
      typeof turnDeadline === "number"
        ? turnDeadline - serverClockOffset
        : null;
    const isMyDeadline =
      gameStage === GameStage.INITIAL_PEEK ||
      (turnPhase === TurnPhase.ABILITY ? isAbilityPlayer : isMyTurn);
    if (
      clientDeadline &&
      clientDeadline > now &&
      turnTimerMs > 0 &&
      isMyDeadline &&
      (gameStage === GameStage.PLAYING ||
        gameStage === GameStage.FINAL_TURNS ||
        gameStage === GameStage.INITIAL_PEEK)
    ) {
      return { expireAt: clientDeadline, durationMs: turnTimerMs };
    }
    return null;
  }, [props]);

  // Keyboard play: keys map onto the exact handlers the pointer UI uses, so
  // eligibility rules stay single-sourced (an action you can't click, you
  // can't key). Skipped while typing or while a modal is up.
  useEffect(() => {
    const isTyping = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return (
        !!el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.isContentEditable)
      );
    };
    const clickByLabel = (label: string) => {
      const a = getActions().find((x) => x.label === label);
      if (a && !a.disabled) a.onClick?.();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target) || props.hasModal) return;
      if (e.key === " ") {
        // Hold-to-check: keydown starts the same hold the pointer path uses,
        // keyup releases. preventDefault also stops a focused button from
        // double-firing on space.
        e.preventDefault();
        if (e.repeat) return;
        const offered = getActions().some(
          (x) => x.label === "Hold to Check!" && !x.disabled,
        );
        if (offered) beginCallCheckHold();
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "d") return clickByLabel("Draw from Deck");
      if (key === "f") return clickByLabel("Draw from Discard");
      if (key === "x") return clickByLabel("Discard Card");
      if (key === "p") return clickByLabel("Pass Match");
      if (key === "s") {
        const a = getActions().find(
          (x) => x.label.startsWith("Skip") && !x.disabled,
        );
        a?.onClick?.();
        return;
      }
      if (e.key === "Enter") {
        const a = getActions().find(
          (x) => x.variant === "primary" && !x.disabled,
        );
        a?.onClick?.();
        return;
      }
      if (key === "c") {
        sendEvent({ type: "TOGGLE_SIDE_PANEL" });
        return;
      }
      if (e.key === "Escape") {
        if (matchAttempt) setMatchAttempt(null);
        else if (props.isSidePanelOpen)
          sendEvent({ type: "TOGGLE_SIDE_PANEL" });
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        const index = Number(e.key) - 1;
        const hand = props.localPlayer?.hand;
        // An empty slot is null. It takes no click, so it takes no key either: a
        // match attempt on one is dropped and greys the bar out for the window.
        if (!props.localPlayer || !hand?.[index]) return;
        // Same routing as clicking your own card: matching first, then
        // ability targeting, then the discard-phase swap.
        const canMatchNow =
          !!props.matchingOpportunity &&
          props.matchingOpportunity.remainingPlayerIDs.includes(
            props.localPlayer.id,
          ) &&
          !props.hasPassedMatch;
        if (canMatchNow) {
          setMatchAttempt({ cardIndex: index });
          return;
        }
        if (
          props.abilityContext &&
          props.isAbilityPlayer &&
          props.isAbilitySelecting
        ) {
          sendEvent({
            type: "PLAYER_SLOT_CLICKED_FOR_ABILITY",
            playerId: props.localPlayer.id,
            cardIndex: index,
          });
          return;
        }
        if (
          props.isMyTurn &&
          props.turnPhase === TurnPhase.DISCARD &&
          props.localPlayer.pendingDrawnCard
        ) {
          sendEvent({
            type: PlayerActionType.SWAP_AND_DISCARD,
            payload: { handCardIndex: index },
          });
        }
        return;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") endCallCheckHold();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    getActions,
    props,
    matchAttempt,
    beginCallCheckHold,
    endCallCheckHold,
    sendEvent,
  ]);

  const contextValue = useMemo(
    () => ({
      matchAttempt,
      setMatchAttempt,
      getActions,
      getPromptText,
      getTimedIndicator,
    }),
    [matchAttempt, getActions, getPromptText, getTimedIndicator],
  );

  return (
    <ActionControllerContext.Provider value={contextValue}>
      {children}
    </ActionControllerContext.Provider>
  );
};

export const useActionController = () => {
  const context = useContext(ActionControllerContext);
  if (!context) {
    throw new Error(
      "useActionController must be used within an ActionController.",
    );
  }
  return context;
};
