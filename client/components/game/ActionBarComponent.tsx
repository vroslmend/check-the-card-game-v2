import React from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import ActionButton, { HOLD_MS } from "./ActionButton";
import { useActionController } from "./ActionController";
import { useUISelector, type UIMachineSnapshot } from "@/context/GameUIContext";
import { BubbleSkin, useSize, type Size } from "@/components/ui/Bubble";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { play } from "@/lib/sounds";

// An action is "in flight" from emit until the next server state lands; cap
// the disable so a silently-rejected action (no broadcast) can't wedge the
// bar on a slow link.
const PENDING_UNSTICK_MS = 4000;
const selectPendingSince = (s: UIMachineSnapshot) =>
  s.context.pendingActionSince;

export interface Action {
  /** What the action is, for screen readers, keys and the probe. */
  label: string;
  /** What the button says. */
  text: string;
  /** primary = the one accent-filled button; secondary = bare. */
  variant?: "primary" | "secondary";
  onClick?: () => void;
  /** Set for a hold-to-confirm button, which fills while it is held. */
  onPointerDown?: React.PointerEventHandler<HTMLButtonElement>;
  onPointerUp?: React.PointerEventHandler<HTMLButtonElement>;
  isHeld?: boolean;
  disabled?: boolean;
}

// A long turn only shows its clock for the final stretch; one that runs from
// second zero reads as pressure, not help. Shorter windows show all of it.
const COUNTDOWN_REVEAL_MS = 15_000;
const HURRY_MS = 5_000;

const RIM = 1.5;

/** The time left, as the bubble's own rim running out towards the top. It is set
 *  against the real deadline, so nothing the board does can make it drift. */
const TimeLeft = ({
  expireAt,
  spanMs,
  size,
  corner,
}: {
  expireAt: number;
  spanMs: number;
  size: Size;
  corner: number;
}) => {
  const line = React.useRef<SVGRectElement>(null);
  const w = size.width - RIM * 2;
  const h = size.height - RIM * 2;
  const r = Math.min(corner - RIM, h / 2);
  React.useLayoutEffect(() => {
    const el = line.current;
    const left = expireAt - Date.now();
    if (left <= 0 || !el) return;
    // The outline starts where the top edge does. Centring what is left of it on
    // the middle of that edge makes both ends run out together.
    const round = 2 * (w - 2 * r) + 2 * (h - 2 * r) + 2 * Math.PI * r;
    const middle = (w / 2 - r) / round;
    const at = (share: number) => ({
      strokeDasharray: `${share} ${1 - share}`,
      strokeDashoffset: `${share / 2 - middle}`,
    });
    const run = el.animate([at(Math.min(1, left / spanMs)), at(0)], {
      duration: left,
      fill: "forwards",
    });
    const hurry = el.animate(
      { stroke: ["hsl(var(--ink) / 0.55)", "hsl(var(--suit-red))"] },
      // Below zero it is already red, and stays so when the bubble changes size.
      { duration: 600, delay: left - HURRY_MS, fill: "both" },
    );
    return () => {
      run.cancel();
      hurry.cancel();
    };
  }, [expireAt, spanMs, w, h, r]);
  return (
    <motion.svg
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <rect
        ref={line}
        x={RIM}
        y={RIM}
        rx={r}
        // Of the bubble itself, so the rim stays on it while it changes size.
        style={{
          width: `calc(100% - ${RIM * 2}px)`,
          height: `calc(100% - ${RIM * 2}px)`,
        }}
        pathLength={1}
        fill="none"
        strokeWidth={RIM * 2}
      />
    </motion.svg>
  );
};

const GONE = { opacity: 0, scale: 0.92, filter: "blur(6px)" };
const HERE = {
  opacity: 1,
  scale: 1,
  filter: "blur(0px)",
  // A filter that does nothing still costs a layer.
  transitionEnd: { filter: "none" },
};
const ARRIVE = { duration: 0.24, delay: 0.05, ease: "easeOut" } as const;
const LEAVE = { duration: 0.13, ease: "easeIn" } as const;
const SLIDE = { type: "spring", visualDuration: 0.3, bounce: 0.2 } as const;

/** One sentence that turns into the next. A word both of them share slides over
 *  to its new place, and only the rest is replaced. */
const Say = ({ text }: { text: string }) => {
  const count: Record<string, number> = {};
  return (
    <span aria-hidden>
      <AnimatePresence initial={false} mode="popLayout">
        {text.split(" ").map((word) => {
          count[word] = (count[word] ?? 0) + 1;
          return (
            <motion.span
              key={word + count[word]}
              layout="position"
              className="inline-block whitespace-pre"
              initial={GONE}
              animate={{ ...HERE, transition: ARRIVE }}
              exit={{ ...GONE, transition: LEAVE }}
              transition={SLIDE}
            >
              {word}{" "}
            </motion.span>
          );
        })}
      </AnimatePresence>
    </span>
  );
};

/** What the bubble holds right now. When it is about something else, the old
 *  contents fade where they are and the new ones come up in their place, so the
 *  shape does the moving and no word crosses another. */
const Contents = ({
  note,
  actions,
  isPending,
  onSize,
}: {
  note: string | null;
  actions: Action[];
  isPending: boolean;
  onSize: (size: Size) => void;
}) => {
  const isPresent = useIsPresent();
  const ref = useSize((size) => {
    if (isPresent) onSize(size);
  });
  return (
    <motion.div
      ref={ref}
      // Still on screen for a moment after it is over. Nothing in it may be
      // pressed, or read out, by then.
      inert={!isPresent}
      className="absolute left-1/2 top-1/2 flex w-max -translate-x-1/2 -translate-y-1/2 flex-col items-center"
      initial={GONE}
      animate={{ ...HERE, transition: ARRIVE }}
      exit={{ ...GONE, transition: LEAVE }}
    >
      {note && (
        <p
          className={cn(
            "max-w-[min(100vw-2.5rem,26rem)] text-balance px-5 text-center text-[0.9375rem] font-bold leading-5 text-ink tiny:px-4 tiny:text-sm sideways:max-w-60",
            actions.length > 0 ? "pb-0.5 pt-2.5 tiny:pt-2" : "py-3 tiny:py-2.5",
          )}
        >
          <Say text={note} />
        </p>
      )}
      {actions.length > 0 && (
        <div className="flex w-full items-center gap-1.5 p-1.5 tiny:gap-1 tiny:p-1">
          {/* A button that joins grows in, and the ones already there make room. */}
          <AnimatePresence initial={false}>
            {actions.map((action) => (
              <motion.div
                // Without its tally, or picking another card would swap the
                // button for a new one.
                key={action.label.split(" (")[0]}
                className="flex"
                style={{ flexGrow: 1 }}
                initial={{ ...GONE, width: 0, flexGrow: 0 }}
                animate={{ ...HERE, width: "auto", flexGrow: 1 }}
                exit={{ ...GONE, width: 0, flexGrow: 0, transition: LEAVE }}
                transition={{ ...ARRIVE, width: SLIDE, flexGrow: SLIDE }}
              >
                <ActionButton
                  action={isPending ? { ...action, disabled: true } : action}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </motion.div>
  );
};

const ActionBarComponent: React.FC = () => {
  const { getActions, getPromptText, getTimedIndicator } =
    useActionController();
  const now = { actions: getActions(), promptText: getPromptText() };
  const timedIndicator = getTimedIndicator();
  const pendingSince = useUISelector(selectPendingSince);
  // Re-render once when a hidden clock's reveal moment arrives: broadcasts
  // alone won't wake this component at the right time.
  const [, forceTick] = React.useReducer((n: number) => n + 1, 0);
  const expireAt = timedIndicator?.expireAt ?? null;
  const spanMs = Math.min(COUNTDOWN_REVEAL_MS, timedIndicator?.durationMs ?? 0);
  const revealAt = expireAt === null ? null : expireAt - spanMs;
  React.useEffect(() => {
    if (revealAt === null) return;
    const wait = revealAt - Date.now();
    if (wait <= 0) return;
    const t = setTimeout(() => {
      forceTick();
      play("timerTail");
    }, wait + 20);
    return () => clearTimeout(t);
  }, [revealAt]);
  const isPending =
    pendingSince !== null && Date.now() - pendingSince < PENDING_UNSTICK_MS;
  // Same wake-up trick for the unstick moment.
  React.useEffect(() => {
    if (pendingSince === null) return;
    const wait = pendingSince + PENDING_UNSTICK_MS - Date.now();
    if (wait <= 0) return;
    const t = setTimeout(forceTick, wait + 20);
    return () => clearTimeout(t);
  }, [pendingSince]);
  const showClock =
    revealAt !== null &&
    expireAt !== null &&
    Date.now() >= revealAt &&
    Date.now() < expireAt;

  // A move clears what led to it (the card picked to match) before the server has
  // answered. The bubble waits for the answer, or it would show a question that
  // is already over on its way to the next one.
  const settled = React.useRef(now);
  if (!isPending) settled.current = now;
  const { actions, promptText } = settled.current;

  // Its buttons are round, so its corners are half a button plus the room around
  // it. That keeps the two curves parallel.
  const corner = useMediaQuery("(max-height: 700px)") ? 24 : 28;
  const [size, setSize] = React.useState<Size | null>(null);
  const open = actions.length > 0 || promptText !== null;
  // Every set of buttons ends in one no other set has, so this changes when the
  // question does and not when a button joins or leaves.
  const topic = actions.at(-1)?.label ?? "words";

  // Red spreads from the middle of the button being held to the far corner.
  const bubble = React.useRef<HTMLDivElement>(null);
  const isHolding = actions.some((a) => a.isHeld);
  React.useLayoutEffect(() => {
    const skin = bubble.current;
    const held = skin?.querySelector("[data-held]");
    if (!isHolding || !skin || !held) return;
    const from = skin.getBoundingClientRect();
    const key = held.getBoundingClientRect();
    const x = key.x + key.width / 2 - from.x;
    const y = key.y + key.height / 2 - from.y;
    const r = Math.hypot(
      Math.max(x, from.width - x),
      Math.max(y, from.height - y),
    );
    skin.style.setProperty("--flood-x", `${x}px`);
    skin.style.setProperty("--flood-y", `${y}px`);
    skin.style.setProperty("--flood-r", `${r}px`);
  }, [isHolding]);

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {promptText}
      </p>
      <AnimatePresence>
        {open && (
          <motion.div
            key="bubble"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ ...SLIDE, opacity: { duration: 0.15 } }}
          >
            <BubbleSkin
              ref={bubble}
              size={size}
              className="action-bubble"
              data-holding={isHolding || undefined}
              style={
                {
                  borderRadius: corner,
                  "--hold": `${HOLD_MS}ms`,
                } as React.ComponentProps<typeof motion.div>["style"]
              }
            >
              <span aria-hidden className="bubble-flood" />
              <AnimatePresence>
                {showClock && size && (
                  <TimeLeft
                    key={expireAt}
                    expireAt={expireAt}
                    spanMs={spanMs}
                    size={size}
                    corner={corner}
                  />
                )}
              </AnimatePresence>
              <AnimatePresence initial={false}>
                <Contents
                  key={topic}
                  note={promptText}
                  actions={actions}
                  isPending={isPending}
                  onSize={setSize}
                />
              </AnimatePresence>
            </BubbleSkin>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default ActionBarComponent;
