import type { ReactNode } from "react";
import { type Card, CardRank, Suit } from "shared-types";
import { cn } from "@/lib/utils";

/* Drawn rather than typed. The suit characters come from whatever font the
   device has, and some phones swap them for emoji. */
const SUIT_PATH: Record<Suit, string> = {
  [Suit.Hearts]:
    "M50 92C22 68 6 50 6 31 6 16 17 6 30 6c9 0 16 4 20 12C54 10 61 6 70 6c13 0 24 10 24 25 0 19-16 37-44 61Z",
  [Suit.Diamonds]:
    "M50 3C59 20 72 37 89 50 72 63 59 80 50 97 41 80 28 63 11 50 28 37 41 20 50 3Z",
  [Suit.Spades]:
    "M50 4C57 21 93 38 93 63c0 13-10 21-21 21-8 0-14-3-18-9 1 9 4 15 11 21H35c7-6 10-12 11-21-4 6-10 9-18 9C17 84 7 76 7 63 7 38 43 21 50 4Z",
  [Suit.Clubs]:
    "M50 4a21 21 0 0 1 19 30 21 21 0 1 1-15 38c1 10 4 17 11 24H35c7-7 10-14 11-24a21 21 0 1 1-15-38A21 21 0 0 1 50 4Z",
};

export const isRedSuit = (suit: Suit) =>
  suit === Suit.Hearts || suit === Suit.Diamonds;

/** A suit at text size. */
export const SuitMark = ({
  suit,
  className,
}: {
  suit: Suit;
  className?: string;
}) => (
  <svg viewBox="0 0 100 100" aria-hidden className={className}>
    <path d={SUIT_PATH[suit]} fill="currentColor" />
  </svg>
);

const Pip = ({
  suit,
  x,
  y,
  size,
}: {
  suit: Suit;
  x: number;
  y: number;
  size: number;
}) => (
  <path
    d={SUIT_PATH[suit]}
    transform={`translate(${x} ${y}) scale(${size / 100})`}
  />
);

const Eye = ({
  x,
  y,
  w,
  lashes,
}: Record<"x" | "y" | "w", number> & { lashes?: boolean }) => {
  const h = w * 0.56;
  const k = w / 78;
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="card-eye">
        {lashes && (
          <path
            d={`M${w * 0.2} ${-h * 0.12}l${-7 * k} ${-10 * k}M${w * 0.5} ${-h * 0.3}v${-12 * k}M${w * 0.8} ${-h * 0.12}l${7 * k} ${-10 * k}`}
            fill="none"
            stroke="currentColor"
            strokeWidth={6 * k}
            strokeLinecap="round"
          />
        )}
        <path
          d={`M0 ${h / 2}Q${w / 2} ${-h * 0.62} ${w} ${h / 2}Q${w / 2} ${h * 1.62} 0 ${h / 2}Z`}
        />
        <circle cx={w / 2} cy={h / 2} r={h * 0.36} fill="hsl(var(--paper))" />
        <circle cx={w / 2} cy={h / 2} r={h * 0.17} />
      </g>
    </g>
  );
};

/** What the card does in this game: a King looks at two cards, a Queen at one,
 *  and a Jack only swaps. Everything else shows its suit. */
const Figure = ({ card }: { card: Card }) => {
  switch (card.rank) {
    case CardRank.King:
      return (
        <>
          <Eye x={7} y={86} w={41} />
          <Eye x={52} y={86} w={41} />
        </>
      );
    case CardRank.Queen:
      return <Eye x={18} y={92} w={64} lashes />;
    case CardRank.Jack:
      return (
        <g
          transform="translate(25 73) scale(.725)"
          fill="none"
          stroke="currentColor"
          strokeWidth={13}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 18H70M52 0l18 18-18 18M76 62H10M28 44L10 62l18 18" />
        </g>
      );
    default:
      return <Pip suit={card.suit} x={29} y={68} size={62} />;
  }
};

const Front = ({
  label,
  suit,
  className,
  children,
}: {
  label: string;
  suit: Suit;
  className?: string;
  children: ReactNode;
}) => (
  <div
    className={cn(
      "card-stock card-stock-front relative h-full w-full rounded-playing",
      className,
    )}
  >
    <svg
      viewBox="0 0 100 140"
      className="absolute inset-0 h-full w-full font-game"
      fill="currentColor"
      style={{
        color: `hsl(var(${isRedSuit(suit) ? "--paper-red" : "--paper-ink"}))`,
      }}
    >
      {children}
      <text
        x={label === "10" ? 6 : 8}
        y={50}
        fontSize={label === "10" ? 54 : 58}
        fontWeight={900}
        letterSpacing={label === "10" ? -6 : -2}
      >
        {label}
      </text>
    </svg>
  </div>
);

/** The front of a card, at any size. */
export const CardFace = ({
  card,
  className,
}: {
  card: Card;
  className?: string;
}) => {
  const isCourt =
    card.rank === CardRank.King ||
    card.rank === CardRank.Queen ||
    card.rank === CardRank.Jack;
  return (
    <Front
      label={card.rank === CardRank.Ten ? "10" : card.rank}
      suit={card.suit}
      className={className}
    >
      <Figure card={card} />
      {isCourt && <Pip suit={card.suit} x={64} y={13} size={26} />}
    </Front>
  );
};

/** A person's own card: their initial where the rank would be. */
export const NameCard = ({ name, suit }: { name: string; suit: Suit }) => (
  <Front label={(name.trim()[0] ?? "?").toUpperCase()} suit={suit}>
    <Pip suit={suit} x={29} y={68} size={62} />
  </Front>
);
