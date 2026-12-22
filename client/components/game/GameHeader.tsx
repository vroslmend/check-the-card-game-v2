"use client";

import React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ChevronLeft,
  Copy,
  PanelRightClose,
  PanelRightOpen,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  useUIActorRef,
  useUISelector,
  type UIMachineSnapshot,
} from "@/context/GameUIContext";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { BrandMark } from "@/components/ui/BrandMark";
import { Bubble, BUBBLE_ICON } from "@/components/ui/Bubble";
import { getVolume, isMuted, play, setMuted, setVolume } from "@/lib/sounds";

const selectGameHeaderProps = (state: UIMachineSnapshot) => ({
  gameId: state.context.gameId,
  isSidePanelOpen: state.context.isSidePanelOpen,
  chatCount: state.context.currentGameState?.chat?.length ?? 0,
});

export const GameHeader = () => {
  const { send } = useUIActorRef();
  const { gameId, isSidePanelOpen, chatCount } = useUISelector(
    selectGameHeaderProps,
  );

  // Baseline on first sight: history isn't news (mount/rejoin shows no dot).
  const seenChatCountRef = React.useRef<number | null>(null);
  if (seenChatCountRef.current === null) seenChatCountRef.current = chatCount;
  React.useEffect(() => {
    if (isSidePanelOpen) seenChatCountRef.current = chatCount;
  }, [isSidePanelOpen, chatCount]);
  const hasUnread =
    !isSidePanelOpen && chatCount > (seenChatCountRef.current ?? 0);

  const [copied, setCopied] = React.useState(false);
  const copyCode = () => {
    if (!gameId) return;
    navigator.clipboard?.writeText(gameId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  // Default true matches the SSR value (no localStorage on the server); the
  // effect syncs the real preference after mount — no hydration mismatch
  // when the user has previously unmuted.
  const [muted, setMutedState] = React.useState(true);
  const [volume, setVolumeState] = React.useState(0.7);
  React.useEffect(() => {
    setMutedState(isMuted());
    setVolumeState(getVolume());
  }, []);
  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
    // Audible confirmation exactly when turning sound ON (gain is already
    // open by the time this fires; muting stays silent).
    play("click");
  };
  // Dragging the slider is the finer control: 0 mutes, any positive value
  // unmutes so raising the level always makes sound audible.
  const changeVolume = (next: number) => {
    setVolume(next);
    setVolumeState(next);
    const shouldMute = next === 0;
    if (shouldMute !== muted) {
      setMuted(shouldMute);
      setMutedState(shouldMute);
    }
  };

  return (
    <header className="relative z-20 flex h-[var(--bar)] shrink-0 items-center justify-between px-3 font-game md:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <Link
          href="/"
          className="bubble press group flex h-10 items-center gap-2 rounded-full pl-2.5 pr-4 text-[1.0625rem] font-extrabold tracking-tight text-ink tiny:h-9 max-[23.5rem]:pr-3"
        >
          <ChevronLeft className="h-4 w-4 text-ink-muted transition-transform group-hover:-translate-x-0.5" />
          <BrandMark className="h-6" />
          <span className="max-[23.5rem]:sr-only">Check!</span>
        </Link>
        {gameId && (
          <Bubble>
            <button
              onClick={copyCode}
              className="press flex h-10 items-center rounded-full px-4 text-sm font-bold text-ink-muted hover:text-ink tiny:h-9"
              aria-label={copied ? "Code copied" : `Copy game code ${gameId}`}
            >
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span
                  key={copied ? "copied" : "code"}
                  className={
                    copied
                      ? "flex items-center gap-1.5 text-ink"
                      : "flex items-center gap-2 tracking-widest tabular-nums"
                  }
                  initial={{ opacity: 0, filter: "blur(5px)", scale: 0.9 }}
                  animate={{
                    opacity: 1,
                    filter: "blur(0px)",
                    scale: 1,
                    transitionEnd: { filter: "none" },
                  }}
                  exit={{ opacity: 0, filter: "blur(5px)", scale: 0.9 }}
                  transition={{ duration: 0.18 }}
                >
                  {copied ? "Copied" : gameId}
                  {copied ? (
                    <Check
                      className="h-3.5 w-3.5 text-accent"
                      strokeWidth={3}
                    />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </motion.span>
              </AnimatePresence>
            </button>
          </Bubble>
        )}
      </div>

      <Bubble from="right" className="items-center p-0.5 tiny:p-0">
        {/* The volume takes its room at once and the bubble stretches to show
            it, so nothing to its right moves. */}
        <div className="group flex items-center">
          <div className="flex w-0 items-center overflow-hidden opacity-0 transition-opacity duration-200 group-hover:w-30 group-hover:opacity-100 group-has-focus-visible:w-30 group-has-focus-visible:opacity-100">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
              aria-label="Sound volume"
              className="volume ml-4 mr-2 w-24 shrink-0"
              style={{ "--at": muted ? 0 : volume } as React.CSSProperties}
            />
          </div>
          <button
            onClick={toggleMute}
            className={BUBBLE_ICON}
            aria-label={muted ? "Turn sound on" : "Turn sound off"}
          >
            {muted ? (
              <VolumeX className="h-4 w-4" />
            ) : volume < 0.5 ? (
              <Volume1 className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
        </div>

        <ThemeToggle />

        <button
          onClick={() => {
            play("click");
            send({ type: "TOGGLE_SIDE_PANEL" });
          }}
          className={`relative ${BUBBLE_ICON}`}
          aria-label={
            hasUnread ? "Toggle side panel (new messages)" : "Toggle side panel"
          }
        >
          <AnimatePresence initial={false} mode="wait">
            <motion.span
              key={isSidePanelOpen ? "open" : "closed"}
              initial={{ opacity: 0, rotate: -90 }}
              animate={{ opacity: 1, rotate: 0 }}
              exit={{ opacity: 0, rotate: 90 }}
              transition={{ duration: 0.2 }}
              className="flex items-center justify-center"
            >
              {isSidePanelOpen ? (
                <PanelRightClose className="h-4 w-4" />
              ) : (
                <PanelRightOpen className="h-4 w-4" />
              )}
            </motion.span>
          </AnimatePresence>
          {hasUnread && (
            <span
              className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent"
              aria-hidden
            />
          )}
        </button>
      </Bubble>
    </header>
  );
};
