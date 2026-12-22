"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  useUIActorRef,
  useUISelector,
  type UIMachineSnapshot,
} from "@/context/GameUIContext";
import { ColdStartWaitNotice } from "@/components/modals/ColdStartWaitNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Loader, Users, ArrowRight } from "lucide-react";
import { toast } from "sonner";

const selectRejoinModalProps = (state: UIMachineSnapshot) => {
  return {
    gameId: state.context.gameId,
    modalInfo: state.context.modal,
    isLoading: state.hasTag("loading"),
  };
};

export function RejoinModal() {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { send } = useUIActorRef();
  const { gameId, modalInfo, isLoading } = useUISelector(
    selectRejoinModalProps,
  );
  const router = useRouter();

  const [playerName, setPlayerName] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("localPlayerName") || "";
    }
    return "";
  });

  const isVisible = modalInfo?.type === "rejoin";

  // The machine drops the modal the moment the seat is confirmed, while the
  // dialog is still on screen fading out. Without these two it would change its
  // wording and offer the button again on the way.
  const [shownInfo, setShownInfo] = useState(modalInfo);
  if (modalInfo && modalInfo !== shownInfo) setShownInfo(modalInfo);
  const isBusy = isLoading || !isVisible;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (playerName.trim().length < 2) {
      toast.error("Please enter a name with at least 2 characters.");
      return;
    }
    if (!gameId) {
      toast.error("Game ID is missing. Cannot join.");
      return;
    }

    localStorage.setItem("localPlayerName", playerName.trim());

    send({
      type: "JOIN_GAME_REQUESTED",
      playerName: playerName.trim(),
      gameId,
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && playerName.trim() && !isBusy) {
      handleSubmit(e);
    }
  };

  return (
    // The prompt is a required decision: dismissing it (outside click, ESC or
    // an X button) used to leave the page with no way to bring the form back.
    // It is now non-dismissible, with an explicit "back to home" link instead.
    <Dialog open={isVisible}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus();
        }}
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        className="gap-0 overflow-hidden p-0 font-game sm:max-w-md"
      >
        <form onSubmit={handleSubmit} className="relative p-6 md:p-8">
          <DialogHeader className="mb-6 text-center">
            <div className="inline-flex items-center justify-center gap-2 mx-auto">
              <div className="rounded-full bg-surface-2 p-2">
                <Users className="h-5 w-5 text-ink-muted" />
              </div>
              <DialogTitle
                ref={titleRef}
                tabIndex={-1}
                className="text-3xl font-extrabold tracking-tight text-ink"
              >
                {shownInfo?.title || "Join Game"}
              </DialogTitle>
            </div>
            <DialogDescription className="text-ink-muted mt-2">
              {shownInfo?.message || `You've been invited to game ${gameId}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mb-8">
            <div className="space-y-2">
              <Label
                htmlFor="player-name-rejoin"
                className="text-sm font-normal text-ink-muted"
              >
                What should we call you?
              </Label>
              <Input
                id="player-name-rejoin"
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Enter your name"
                className="field h-12 rounded-full border-0 px-5 text-center text-lg font-bold focus-visible:ring-0"
                onKeyDown={onKeyDown}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="flex flex-col items-center justify-center gap-3">
            <Button
              type="submit"
              disabled={isBusy || !playerName.trim()}
              className="action-key h-12 w-full rounded-full px-7 text-base font-bold text-accent-ink"
            >
              {isBusy ? (
                <>
                  <Loader className="mr-2 h-4 w-4 animate-spin" />
                  Joining...
                </>
              ) : (
                <span className="flex items-center gap-2">
                  Confirm and Join
                  <ArrowRight className="h-4 w-4" />
                </span>
              )}
            </Button>
            <button
              type="button"
              onClick={() => router.push("/")}
              disabled={isBusy}
              className="text-sm text-ink-muted hover:text-ink underline-offset-4 hover:underline transition-colors disabled:opacity-50"
            >
              No thanks, take me home
            </button>
          </div>

          <ColdStartWaitNotice className="text-center" />
        </form>
      </DialogContent>
    </Dialog>
  );
}
