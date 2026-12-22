import { useId } from "react";
import { cn } from "@/lib/utils";
import type { SignatureArt } from "@/lib/signatures";
import styles from "./Signature.module.css";

const WRITE_MS = 1350;
const PEN_LIFT_MS = 55;

interface SignatureProps {
  art: SignatureArt;
  /** Milliseconds until the pen starts. Leave out for a finished signature. */
  writeAfter?: number;
  onWritten?: () => void;
  className?: string;
}

/** A signature, either finished or being written one pen stroke at a time. */
export function Signature({
  art,
  writeAfter,
  onWritten,
  className,
}: SignatureProps) {
  // React's ids carry characters that url(#...) does not accept.
  const maskId = `pen${useId().replace(/\W/g, "")}`;
  const isWriting = writeAfter !== undefined;
  const totalLength = art.strokes.reduce((sum, [, length]) => sum + length, 0);
  let startsAt = writeAfter ?? 0;

  return (
    <svg
      viewBox={`0 0 1000 ${art.height}`}
      className={cn("overflow-visible", className)}
      aria-hidden
    >
      {isWriting && (
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x={-100}
          y={-100}
          width={1200}
          height={art.height + 200}
        >
          <g
            fill="none"
            stroke="#fff"
            strokeWidth={art.penWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {art.strokes.map(([path, length], i) => {
              const duration = Math.max(70, (WRITE_MS * length) / totalLength);
              const delay = startsAt;
              startsAt += duration + PEN_LIFT_MS;
              return (
                <path
                  key={i}
                  d={path}
                  pathLength={1}
                  className={styles.pen}
                  style={{
                    animationDelay: `${Math.round(delay)}ms`,
                    animationDuration: `${Math.round(duration)}ms`,
                  }}
                  onAnimationEnd={
                    i === art.strokes.length - 1 ? onWritten : undefined
                  }
                />
              );
            })}
          </g>
        </mask>
      )}
      <path
        d={art.ink}
        fill="currentColor"
        fillRule={art.fillRule}
        stroke="currentColor"
        strokeWidth={art.inkStroke}
        strokeLinejoin="round"
        mask={isWriting ? `url(#${maskId})` : undefined}
      />
    </svg>
  );
}
