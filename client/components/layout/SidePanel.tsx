"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Ban,
  Flag,
  Info,
  MessageCircle,
  ScrollText,
  Send,
  Shuffle,
  Sparkles,
  Trophy,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useUIActorRef,
  useUISelector,
  type UIMachineSnapshot,
} from "@/context/GameUIContext";
import { cn } from "@/lib/utils";

const MAX_CHAT_MESSAGE_LENGTH = 500;
const TAB_KEY = "check:panel-tab";
const GROUP_WINDOW_MS = 2 * 60 * 1000;

type Tab = "activity" | "chat" | "standings";

const selectSidePanelProps = (state: UIMachineSnapshot) => ({
  isOpen: state.context.isSidePanelOpen,
  log: state.context.currentGameState?.log,
  chat: state.context.currentGameState?.chat,
  localPlayerId: state.context.localPlayerId,
  players: state.context.currentGameState?.players,
  turnOrder: state.context.currentGameState?.turnOrder,
  playerWins: state.context.currentGameState?.playerWins,
  playerTotals: state.context.currentGameState?.playerTotals,
  roundEpoch: state.context.currentGameState?.roundEpoch,
});

const formatTime = (timestamp: string) => {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

// Same display-only glyph map as the caption rail.
const glyphFor = (message: string): LucideIcon => {
  const m = message.toLowerCase();
  if (m.includes("matched")) return Sparkles;
  if (m.includes("shuffl")) return Shuffle;
  if (m.includes("disqualified")) return Ban;
  if (m.includes("called check") || m.includes("final turn")) return Flag;
  return Info;
};

/** Keeps a scroll container pinned to the bottom as new entries arrive. */
const useStickToBottom = (dependency: number, active: boolean) => {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && active) el.scrollTop = el.scrollHeight;
  }, [dependency, active]);
  return ref;
};

const TabChip = ({
  active,
  onClick,
  children,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  badge?: number;
}) => (
  <button
    onClick={onClick}
    className={cn(
      "relative flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-bold transition-colors *:relative",
      active ? "text-ink" : "text-ink-muted hover:text-ink",
    )}
  >
    {active && (
      <motion.span
        aria-hidden
        layoutId="panel-tab"
        className="absolute! inset-0 rounded-full bg-ink/10"
        transition={{ type: "spring", visualDuration: 0.28, bounce: 0.2 }}
      />
    )}
    <span className="flex items-center gap-1.5">{children}</span>
    {badge ? (
      <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-ink">
        {badge > 9 ? "9+" : badge}
      </span>
    ) : null}
  </button>
);

export const SidePanel = () => {
  const { send } = useUIActorRef();
  const {
    isOpen,
    log,
    chat,
    localPlayerId,
    players,
    turnOrder,
    playerWins,
    playerTotals,
    roundEpoch,
  } = useUISelector(selectSidePanelProps);
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window === "undefined") return "activity";
    return (sessionStorage.getItem(TAB_KEY) as Tab) || "activity";
  });
  const chatCount = chat?.length ?? 0;

  // Chat-tab unread: counts messages that arrived while Chat wasn't visible.
  const seenRef = useRef<number>(chatCount);
  const chatVisible = isOpen && tab === "chat";
  useEffect(() => {
    if (chatVisible) seenRef.current = chatCount;
  }, [chatVisible, chatCount]);
  const unread = chatVisible ? 0 : Math.max(0, chatCount - seenRef.current);

  const pickTab = (next: Tab) => {
    setTab(next);
    sessionStorage.setItem(TAB_KEY, next);
  };

  const logRef = useStickToBottom(
    log?.length ?? 0,
    isOpen && tab === "activity",
  );
  const chatRef = useStickToBottom(chatCount, chatVisible);
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (chatVisible && window.matchMedia("(pointer: fine)").matches) {
      // preventScroll: focusing an input still off-screen (the panel enters
      // from x:100%) otherwise scrolls the overflow-hidden board sideways and
      // drags every card with it (the chat-tab-only board jolt).
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [chatVisible]);

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const message = draft.trim();
    if (!message) return;
    send({ type: "SUBMIT_CHAT_MESSAGE", message });
    setDraft("");
  };

  // Same order as the end screen's block, so the two read as one board at two
  // densities: wins first, the lower total separating equal wins. Seat order
  // settles the rest, which is the whole table in round one and is why this
  // list does not reshuffle itself every time a broadcast arrives.
  const standing = useMemo(() => {
    const wins = playerWins ?? {};
    const totals = playerTotals ?? {};
    const seat = (id: string) => {
      const i = (turnOrder ?? []).indexOf(id);
      return i === -1 ? Number.MAX_SAFE_INTEGER : i;
    };
    return Object.values(players ?? {}).sort(
      (a, b) =>
        (wins[b.id] ?? 0) - (wins[a.id] ?? 0) ||
        (totals[a.id] ?? 0) - (totals[b.id] ?? 0) ||
        seat(a.id) - seat(b.id),
    );
  }, [players, turnOrder, playerWins, playerTotals]);
  const scored = standing.some((p) => (playerWins?.[p.id] ?? 0) > 0);

  // Group consecutive same-sender messages within two minutes: one timestamp
  // per group, on its last message.
  const chatRows = useMemo(() => {
    const rows = chat ?? [];
    return rows.map((msg, i) => {
      const next = rows[i + 1];
      const endOfGroup =
        !next ||
        next.senderId !== msg.senderId ||
        new Date(next.timestamp).getTime() - new Date(msg.timestamp).getTime() >
          GROUP_WINDOW_MS;
      const prev = rows[i - 1];
      const startOfGroup =
        !prev ||
        prev.senderId !== msg.senderId ||
        new Date(msg.timestamp).getTime() - new Date(prev.timestamp).getTime() >
          GROUP_WINDOW_MS;
      return { msg, endOfGroup, startOfGroup };
    });
  }, [chat]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.aside
          initial={{ x: "105%" }}
          animate={{ x: 0 }}
          exit={{ x: "105%" }}
          transition={{ type: "spring", visualDuration: 0.34, bounce: 0.12 }}
          className="bubble absolute bottom-2 right-2 top-[calc(var(--bar)+0.25rem)] z-[60] flex w-[calc(100%-1rem)] max-w-sm flex-col overflow-hidden rounded-[1.75rem] font-game"
        >
          <div className="flex h-14 shrink-0 items-center justify-between px-2.5">
            <div className="flex items-center gap-1">
              <TabChip
                active={tab === "activity"}
                onClick={() => pickTab("activity")}
              >
                <ScrollText className="h-3.5 w-3.5" />
                Activity
              </TabChip>
              <TabChip
                active={tab === "chat"}
                onClick={() => pickTab("chat")}
                badge={unread}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Chat
              </TabChip>
              <TabChip
                active={tab === "standings"}
                onClick={() => pickTab("standings")}
              >
                <Trophy className="h-3.5 w-3.5" />
                Standing
              </TabChip>
            </div>
            <button
              onClick={() => send({ type: "TOGGLE_SIDE_PANEL" })}
              className="press rounded-full p-2.5 text-ink-muted hover:bg-ink/10 hover:text-ink"
              aria-label="Close side panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {tab === "activity" ? (
            <div
              ref={logRef}
              className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3"
            >
              {log?.length ? (
                log.map((entry) => {
                  const Icon = glyphFor(entry.message);
                  return (
                    <div key={entry.id} className="flex items-start gap-2.5">
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" />
                      <p className="min-w-0 flex-1 text-sm font-normal leading-snug text-ink-muted">
                        {entry.message}
                      </p>
                      <span className="shrink-0 pt-0.5 text-[10px] tabular-nums text-ink-muted/70">
                        {formatTime(entry.timestamp)}
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className="pt-2 text-xs font-semibold uppercase tracking-widest text-ink-muted">
                  Nothing yet
                </p>
              )}
            </div>
          ) : tab === "standings" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              {/* The round number lives here and nowhere else during play, so
                  in a long session this is the only way to tell round three
                  from round eleven. */}
              <p className="text-sm font-bold text-ink">
                Round {(roundEpoch ?? 0) + 1}
              </p>
              {/* Only while every column is a zero. The table already says who
                  is here; this says why it has nothing in it yet, which a
                  column of zeroes on its own reads as a bug. */}
              {!scored && (
                <p className="mt-0.5 text-xs text-ink-muted">
                  Fills in as rounds are scored.
                </p>
              )}
              {/* Same columns as the end screen's block, in the same order, so
                  the two are recognisably one board. Rendered from round one,
                  zeros and all: a table of names with nothing won yet still
                  says who is here and what it will fill in. */}
              <div className="mt-3 flex items-baseline gap-3 text-[11px] font-semibold uppercase tracking-widest text-ink-muted">
                <span className="w-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">Player</span>
                <span className="w-10 shrink-0 text-right">Wins</span>
                <span className="w-12 shrink-0 text-right">Total</span>
              </div>
              <div className="divide-y divide-hairline">
                {standing.map((player, i) => (
                  <div key={player.id} className="flex items-center gap-3 py-2">
                    <span className="w-4 shrink-0 text-sm font-semibold tabular-nums text-ink-muted">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
                      {player.name}
                      {player.id === localPlayerId && (
                        <span className="ml-1.5 text-xs font-normal text-ink-muted">
                          (you)
                        </span>
                      )}
                    </span>
                    <span className="w-10 shrink-0 text-right text-sm font-semibold tabular-nums text-ink-muted">
                      {playerWins?.[player.id] ?? 0}
                    </span>
                    <span className="w-12 shrink-0 text-right text-sm font-bold tabular-nums text-ink">
                      {playerTotals?.[player.id] ?? 0}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div
                ref={chatRef}
                className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-3"
              >
                {chatRows.length ? (
                  chatRows.map(({ msg, endOfGroup, startOfGroup }) => {
                    const isMine = msg.senderId === localPlayerId;
                    return (
                      <div
                        key={msg.id}
                        className={cn(
                          "flex flex-col",
                          isMine ? "items-end" : "items-start",
                          endOfGroup && "pb-2",
                        )}
                      >
                        {!isMine && startOfGroup && (
                          <p className="px-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                            {msg.senderName}
                          </p>
                        )}
                        <div
                          className={cn(
                            "max-w-[85%] rounded-2xl px-3 py-1.5",
                            isMine
                              ? "bg-ink text-ground"
                              : "bg-ink/10 text-ink",
                          )}
                        >
                          <p className="break-words text-sm">{msg.message}</p>
                        </div>
                        {endOfGroup && (
                          <span className="px-1 pt-0.5 text-[10px] tabular-nums text-ink-muted/70">
                            {formatTime(msg.timestamp)}
                          </span>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <p className="pt-2 text-xs font-semibold uppercase tracking-widest text-ink-muted">
                    No messages yet
                  </p>
                )}
              </div>
              <form
                onSubmit={submitChat}
                className="flex shrink-0 items-center gap-1.5 p-2"
              >
                <input
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={MAX_CHAT_MESSAGE_LENGTH}
                  placeholder="Send a message..."
                  className="field h-10 min-w-0 flex-1 rounded-full px-4 text-sm text-ink outline-none placeholder:text-ink-muted"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-ground disabled:opacity-40"
                  aria-label="Send message"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
};

export default SidePanel;
