"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useUIActorRef, useUISelector } from "@/context/GameUIContext";
import { ColdStartWaitNotice } from "@/components/modals/ColdStartWaitNotice";
import { Segments } from "@/components/ui/Segments";
import { MAX_SEATS, MIN_SEATS } from "shared-types";

const SEAT_CHOICES = Array.from(
  { length: MAX_SEATS - MIN_SEATS + 1 },
  (_, i) => MIN_SEATS + i,
);

interface NewGameModalProps {
  isModalOpen: boolean;
  setIsModalOpen: (isOpen: boolean) => void;
}

export function NewGameModal({
  isModalOpen,
  setIsModalOpen,
}: NewGameModalProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [playerName, setPlayerName] = useState(() => {
    if (typeof localStorage !== "undefined") {
      return localStorage.getItem("localPlayerName") || "";
    }
    return "";
  });
  const [maxPlayers, setMaxPlayers] = useState(4);

  const { send } = useUIActorRef();
  // Loading state lives in the machine, so a failed request re-enables the
  // button instead of leaving the modal stuck on "Creating...".
  const isLoading = useUISelector((s) => s.hasTag("loading"));

  const handleCreateGame = () => {
    if (!playerName.trim()) {
      toast.error("Please enter your name.");
      return;
    }
    localStorage.setItem("localPlayerName", playerName);
    send({ type: "CREATE_GAME_REQUESTED", playerName, maxPlayers });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleCreateGame();
    }
  };

  return (
    <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus();
        }}
        onInteractOutside={(e) => {
          if (isLoading) e.preventDefault();
        }}
        className="gap-0 p-6 font-game sm:max-w-md sm:p-8"
      >
        <DialogTitle
          ref={titleRef}
          tabIndex={-1}
          className="text-3xl font-extrabold tracking-tight text-ink"
        >
          Create a game
        </DialogTitle>
        <DialogDescription className="mt-2 text-sm leading-relaxed text-ink-muted">
          You host the table: share the code, wait for your friends, start when
          everyone is ready.
        </DialogDescription>

        <div className="mt-6">
          <label htmlFor="name" className="text-sm font-semibold text-ink">
            Your name
          </label>
          <input
            id="name"
            type="text"
            placeholder="Enter your name"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            onKeyDown={onKeyDown}
            autoComplete="off"
            maxLength={20}
            className="field mt-2 h-12 w-full rounded-full px-5 text-base text-ink outline-none placeholder:text-ink-muted"
          />
        </div>

        <div className="mt-6">
          <span className="text-sm font-semibold text-ink">Seats</span>
          {/* Selection is ink-filled, not accent: the Create pill stays the one
              accent action on this sheet. */}
          <Segments
            className="mt-2"
            label="Table size"
            options={SEAT_CHOICES}
            value={maxPlayers}
            onChange={setMaxPlayers}
          />
          <p className="mt-2 text-xs text-ink-muted">
            A game can start once two players are seated.
          </p>
        </div>

        <div className="mt-8 flex justify-end">
          <button
            onClick={handleCreateGame}
            disabled={isLoading}
            className="flex h-12 items-center gap-2 rounded-full action-key px-7 text-base font-bold text-accent-ink disabled:cursor-wait disabled:opacity-70"
            data-cursor-link
          >
            {/* Constant label + arrow/spinner swap keeps the button the same
                width while loading (no size jump). */}
            Create game
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowRight className="h-4 w-4" />
            )}
          </button>
        </div>

        <ColdStartWaitNotice />
      </DialogContent>
    </Dialog>
  );
}
