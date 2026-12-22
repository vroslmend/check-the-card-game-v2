"use client";

import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface Size {
  width: number;
  height: number;
}

/** A round button that sits inside a bubble. */
export const BUBBLE_ICON =
  "press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-ink/10 hover:text-ink";

/** The size an element wants to be, whatever is being done to it on the way. */
export const useSize = (onSize: (size: Size) => void) => {
  const latest = React.useRef(onSize);
  latest.current = onSize;
  const observer = React.useRef<ResizeObserver | null>(null);
  return React.useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    latest.current({ width: el.offsetWidth, height: el.offsetHeight });
    observer.current = new ResizeObserver(([entry]) => {
      const box = entry.borderBoxSize[0];
      // Rounded up, or half a pixel of the last letter is cut off.
      latest.current({
        width: Math.ceil(box.inlineSize),
        height: Math.ceil(box.blockSize),
      });
    });
    observer.current.observe(el);
  }, []);
};

/** The skin of a bubble. It takes the size it is given on a spring, the width a
 *  little ahead of the height, so it flows from one shape into the next. */
export const BubbleSkin = ({
  size,
  className,
  children,
  ...rest
}: {
  size: Size | null;
} & React.ComponentProps<typeof motion.div>) => {
  const reducedMotion = useReducedMotion();
  return (
    <motion.div
      className={cn("bubble relative overflow-hidden", className)}
      initial={false}
      animate={size ? { width: size.width, height: size.height } : {}}
      transition={
        reducedMotion
          ? { duration: 0 }
          : {
              width: { type: "spring", visualDuration: 0.3, bounce: 0.3 },
              height: { type: "spring", visualDuration: 0.36, bounce: 0.22 },
            }
      }
      {...rest}
    >
      {children}
    </motion.div>
  );
};

/** A bubble that is always as wide as what is in it. `from` is the side that
 *  stays put while it stretches. */
export const Bubble = ({
  from = "left",
  className,
  children,
}: {
  from?: "left" | "right";
  className?: string;
  children: React.ReactNode;
}) => {
  const [size, setSize] = React.useState<Size | null>(null);
  const ref = useSize(setSize);
  return (
    <BubbleSkin
      size={size}
      className={cn(
        // Centred, not stretched: contents as tall as the bubble could never ask
        // it to be shorter.
        "flex shrink-0 items-center rounded-full",
        from === "right" && "justify-end",
      )}
    >
      <div ref={ref} className={cn("flex w-max shrink-0", className)}>
        {children}
      </div>
    </BubbleSkin>
  );
};
