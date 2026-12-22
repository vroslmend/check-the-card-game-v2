"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useReducedMotion } from "motion/react";
import { Suit } from "shared-types";
import { CardBack } from "@/components/cards/CardBack";
import { SuitMark, isRedSuit } from "@/components/cards/CardArt";
import { Signature } from "@/components/ui/Signature";
import {
  ammarSignature,
  farhanSignature,
  jawadSignature,
  type SignatureArt,
} from "@/lib/signatures";
import { cn } from "@/lib/utils";
import styles from "./SiteFooter.module.css";

interface Maker {
  name: string;
  suit: Suit;
  signature: SignatureArt;
  /** Share of the card's width, so the three read at one size. */
  signatureWidth: string;
}

const MAKERS: readonly Maker[] = [
  {
    name: "Ammar",
    suit: Suit.Hearts,
    signature: ammarSignature,
    signatureWidth: "85%",
  },
  {
    name: "Farhan",
    suit: Suit.Clubs,
    signature: farhanSignature,
    signatureWidth: "72%",
  },
  {
    name: "Jawad",
    suit: Suit.Spades,
    signature: jawadSignature,
    signatureWidth: "84%",
  },
];

const FIRST_SIGNATURE_MS = 1250;
const SIGNATURE_STAGGER_MS = 820;
const VISIBLE_SHARE = 0.4;

/** `still` is the finished footer, and what the server sends. */
type Phase = "still" | "waiting" | "dealing";

function CardIndex({ maker, className }: { maker: Maker; className?: string }) {
  return (
    <span
      className={cn(
        styles.index,
        isRedSuit(maker.suit) && "text-[hsl(var(--paper-red))]",
        className,
      )}
    >
      <span className="block font-black">{maker.name[0]}</span>
      <SuitMark suit={maker.suit} className={styles.suit} />
    </span>
  );
}

function SignedCard({
  maker,
  index,
  phase,
  onDealt,
}: {
  maker: Maker;
  index: number;
  phase: Phase;
  onDealt?: () => void;
}) {
  const [run, setRun] = useState(0);
  const [isSigning, setIsSigning] = useState(false);
  const reduceMotion = useReducedMotion();
  const isDealing = phase === "dealing";

  const signAgain = () => {
    if (phase !== "still" || reduceMotion) return;
    setRun((n) => n + 1);
    setIsSigning(true);
  };

  let writeAfter: number | undefined;
  if (isDealing) writeAfter = FIRST_SIGNATURE_MS + index * SIGNATURE_STAGGER_MS;
  else if (isSigning) writeAfter = 0;

  return (
    <div
      className={cn(styles.card, "group")}
      style={{ "--i": index } as CSSProperties}
      onClick={signAgain}
      data-cursor-icon
    >
      <div className={cn(styles.lift, isDealing && styles.dealt)}>
        {isDealing && (
          <div className={cn(styles.side, styles.back)}>
            <CardBack />
          </div>
        )}
        <div
          className={cn(
            styles.side,
            "card-stock-front text-[hsl(var(--paper-ink))]",
            isDealing && styles.face,
          )}
        >
          <CardIndex maker={maker} />
          <CardIndex maker={maker} className={styles.lowerIndex} />
          <div
            className={styles.signature}
            style={{ width: maker.signatureWidth }}
          >
            <Signature
              key={run}
              art={maker.signature}
              writeAfter={writeAfter}
              onWritten={isDealing ? onDealt : () => setIsSigning(false)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function SiteFooter() {
  const handRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<Phase>("still");
  const reduceMotion = useReducedMotion();

  // The cards are put away only while nobody can see them. A page that loads
  // with the footer already on screen keeps the finished hand.
  useEffect(() => {
    const hand = handRef.current;
    if (!hand || reduceMotion) return;
    let isPutAway = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const share = entry?.intersectionRatio ?? 0;
        if (!isPutAway) {
          isPutAway = share === 0;
          if (isPutAway) setPhase("waiting");
          else observer.disconnect();
        } else if (share >= VISIBLE_SHARE) {
          observer.disconnect();
          setPhase("dealing");
        }
      },
      { threshold: [0, VISIBLE_SHARE] },
    );
    observer.observe(hand);
    return () => {
      observer.disconnect();
      setPhase("still");
    };
  }, [reduceMotion]);

  return (
    <footer
      className={cn(styles.footer, "border-t border-hairline bg-surface-2")}
    >
      <div className={cn(styles.layout, "mx-auto w-full max-w-6xl")}>
        {/* Decoration: the line of text beside them carries the names. */}
        <div
          ref={handRef}
          className={cn(styles.hand, phase === "waiting" && "invisible")}
          aria-hidden
        >
          {MAKERS.map((maker, i) => (
            <SignedCard
              key={maker.name}
              maker={maker}
              index={i}
              phase={phase}
              onDealt={
                i === MAKERS.length - 1 ? () => setPhase("still") : undefined
              }
            />
          ))}
        </div>

        <div className={styles.credit}>
          <p className={cn(styles.names, "text-balance text-ink-muted")}>
            Made by{" "}
            {MAKERS.map((maker, i) => (
              <span key={maker.name}>
                {i > 0 && (i === MAKERS.length - 1 ? " and " : ", ")}
                <span className="font-extrabold text-ink">{maker.name}</span>
              </span>
            ))}
          </p>
          <ul className={cn(styles.links, "font-bold text-ink")}>
            <li>
              <Link href="/rules" className={styles.link}>
                Rules
              </Link>
            </li>
            <li>
              <a
                href="https://github.com/vroslmend/check-the-card-game-v2"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.link}
              >
                Code on GitHub
              </a>
            </li>
          </ul>
        </div>

        <div className={cn(styles.smallPrint, "text-sm text-ink-muted")}>
          <span>© {new Date().getFullYear()} Check!</span>
          <span className={styles.crafted} data-cursor-icon>
            Crafted with{" "}
            <span className={styles.swap}>
              <span>precision.</span>
              <span aria-hidden>brainrot.</span>
            </span>
          </span>
        </div>
      </div>
    </footer>
  );
}
