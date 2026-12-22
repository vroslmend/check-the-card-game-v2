/** The back of a card, at any size. The deck shows how many are left where the
 *  mark would be. */
export function CardBack({ count }: { count?: number }) {
  return (
    <div className="card-stock card-stock-back relative h-full w-full rounded-playing">
      <svg
        viewBox="0 0 100 140"
        aria-hidden
        className="absolute inset-0 h-full w-full font-game text-accent-ink"
      >
        {count === undefined ? (
          <path
            d="M38 71.5l8.5 8.5L63 62"
            fill="none"
            stroke="currentColor"
            strokeWidth={5.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <text
            x={50}
            y={81}
            textAnchor="middle"
            fontSize={31}
            fontWeight={800}
            fill="currentColor"
          >
            {count}
          </text>
        )}
      </svg>
    </div>
  );
}
