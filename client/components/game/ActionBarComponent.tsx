import React from "react";
import { motion, AnimatePresence } from "motion/react";
import ActionButton from "./ActionButton";
import { useActionController } from "./ActionController";
import { useUISelector, type UIMachineSnapshot } from "@/context/GameUIContext";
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

/** The time left, as the capsule's own fill running out. One transform on the
 *  compositor, set against the real deadline, so nothing the board does while
 *  cards are flying can make it stutter or drift. */
const TimeLeft = ({
  expireAt,
  spanMs,
}: {
  expireAt: number;
  spanMs: number;
}) => {
  const fill = React.useRef<HTMLSpanElement>(null);
  const hurry = React.useRef<HTMLSpanElement>(null);
  React.useLayoutEffect(() => {
    const left = expireAt - Date.now();
    if (left <= 0 || !fill.current || !hurry.current) return;
    const shrink = fill.current.animate(
      {
        transform: [`scaleX(${Math.min(1, left / spanMs)})`, "scaleX(0)"],
      },
      { duration: left, fill: "forwards" },
    );
    const redden = hurry.current.animate(
      { opacity: [0, 1] },
      {
        duration: 600,
        delay: Math.max(0, left - HURRY_MS),
        fill: "both",
      },
    );
    return () => {
      shrink.cancel();
      redden.cancel();
    };
  }, [expireAt, spanMs]);
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute inset-0"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <span ref={fill} className="absolute inset-0 origin-left bg-ink/10">
        <span ref={hurry} className="absolute inset-0 bg-accent/45 opacity-0" />
      </span>
    </motion.span>
  );
};

/** Follows its content's width, so the capsule can glide from one set of
 *  buttons to the next without stretching the words inside it. */
const useContentWidth = () => {
  const [width, setWidth] = React.useState<number | null>(null);
  const observer = React.useRef<ResizeObserver | null>(null);
  const ref = React.useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    const measure = () => setWidth(el.offsetWidth);
    measure();
    observer.current = new ResizeObserver(measure);
    observer.current.observe(el);
  }, []);
  return [ref, width] as const;
};

const ActionBarComponent: React.FC = () => {
  const { getActions, getPromptText, getTimedIndicator } =
    useActionController();
  const actions = getActions();
  const promptText = getPromptText();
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
  const now = Date.now();
  const showClock =
    revealAt !== null && expireAt !== null && now >= revealAt && now < expireAt;

  const [contentRef, width] = useContentWidth();
  // With a clock running and nothing to press, the capsule carries the words.
  const words = actions.length === 0 && showClock ? promptText : null;
  const open = actions.length > 0 || words !== null;
  const note = words ? null : promptText;

  return (
    <div className="flex w-full flex-col items-center gap-2 tiny:gap-1 sideways:items-start">
      <div className="flex h-14 items-center justify-center tiny:h-12">
        <AnimatePresence mode="popLayout">
          {open && (
            <motion.div
              key="capsule"
              className="relative overflow-hidden rounded-full border border-hairline bg-surface shadow-lg"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1, width: width ?? "auto" }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{
                type: "spring",
                stiffness: 520,
                damping: 42,
                opacity: { duration: 0.15 },
              }}
            >
              <AnimatePresence>
                {showClock && (
                  <TimeLeft key="clock" expireAt={expireAt} spanMs={spanMs} />
                )}
              </AnimatePresence>
              <div
                ref={contentRef}
                className="relative flex w-max items-center gap-1 p-1.5 tiny:p-1"
              >
                {words && (
                  <span className="flex h-11 items-center px-5 text-[0.9375rem] font-bold text-ink tiny:h-10 tiny:text-sm">
                    {words}
                  </span>
                )}
                {actions.map((action) => (
                  <ActionButton
                    key={action.label}
                    action={isPending ? { ...action, disabled: true } : action}
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {/* Fixed height, two lines above the tiny tier and one below it, so a
          longer sentence never moves the table. */}
      <p
        aria-live="polite"
        className={cn(
          "flex h-10 max-w-[min(92vw,34rem)] sideways:h-10 sideways:max-w-72 sideways:pl-3 sideways:text-left sideways:text-pretty items-start justify-center text-center text-sm font-semibold leading-5 text-ink-muted transition-opacity duration-200 text-balance tiny:h-5",
          !note && "opacity-0",
        )}
      >
        <span className="tiny:truncate sideways:whitespace-normal">{note}</span>
      </p>
    </div>
  );
};

export default ActionBarComponent;
