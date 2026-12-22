import type React from "react";
import type { Action } from "./ActionBarComponent";

// `label` names the action for screen readers, the keyboard shortcuts and the
// probe. `text` is what the button says.

export const createDrawDeckAction = (onClick: () => void): Action => ({
  label: "Draw from Deck",
  text: "Draw",
  variant: "primary",
  onClick,
});

export const createDrawDiscardAction = (
  onClick: () => void,
  card: string,
): Action => ({
  label: "Draw from Discard",
  text: `Take ${card}`,
  onClick,
});

export const createDiscardDrawnCardAction = (onClick: () => void): Action => ({
  label: "Discard Card",
  text: "Discard",
  onClick,
});

/** Held, not clicked, so a stray tap cannot end the round. */
export const createCallCheckAction = (
  onPointerDown: React.PointerEventHandler<HTMLButtonElement>,
  onPointerUp: React.PointerEventHandler<HTMLButtonElement>,
  isHeld: boolean,
): Action => ({
  label: "Hold to Check!",
  text: "Hold to Check",
  onPointerDown,
  onPointerUp,
  isHeld,
});

export const createPassMatchAction = (onClick: () => void): Action => ({
  label: "Pass Match",
  text: "Pass",
  onClick,
});

export const createAttemptMatchAction = (onClick: () => void): Action => ({
  label: "Confirm Match",
  text: "Match",
  variant: "primary",
  onClick,
});

export const createConfirmAbilityAction = (
  onClick: () => void,
  label: string,
  text: string,
  disabled: boolean,
): Action => ({ label, text, variant: "primary", onClick, disabled });

export const createSkipAbilityAction = (
  onClick: () => void,
  label: string,
): Action => ({ label, text: "Skip", onClick });

export const createReadyForPeekAction = (onClick: () => void): Action => ({
  label: "Ready for Peek",
  text: "Ready",
  variant: "primary",
  onClick,
});
