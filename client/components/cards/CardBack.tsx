/** The back of a card, at any size: the game's mark on a weave of itself. */
export function CardBack() {
  return (
    <div className="card-stock card-stock-back relative h-full w-full rounded-playing">
      <span aria-hidden className="card-weave absolute inset-0" />
      <svg
        viewBox="0 0 100 140"
        aria-hidden
        className="absolute inset-0 h-full w-full"
      >
        <path
          d="M33 71l12 14 23-30"
          fill="none"
          stroke="hsl(var(--accent-ink))"
          strokeWidth={9.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
