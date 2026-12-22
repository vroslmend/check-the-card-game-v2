"use client";

import { useLayoutEffect, useRef } from "react";

/** The lamp over the table. It leans over whoever is playing, so you can tell
 *  whose turn it is without reading anything. `seats` are the players it lights:
 *  one, or everybody when it is nobody's turn in particular. */
export const TableLight = ({ seats }: { seats: string[] }) => {
  const ref = useRef<HTMLDivElement>(null);
  const key = seats.join();

  useLayoutEffect(() => {
    const lamp = ref.current;
    const table = lamp?.parentElement;
    if (!lamp || !table) return;
    const aim = () => {
      const box = table.getBoundingClientRect();
      const lit = key
        .split(",")
        .map((id) => table.querySelector(`[data-seat="${CSS.escape(id)}"]`))
        .filter((el) => el !== null)
        .map((el) => el.getBoundingClientRect());
      const middle = (at: (r: DOMRect) => number, otherwise: number) =>
        lit.length
          ? lit.reduce((n, r) => n + at(r), 0) / lit.length
          : otherwise;
      const x = middle((r) => r.x + r.width / 2, box.x + box.width / 2);
      const y = middle((r) => r.y + r.height / 2, box.y + box.height / 2);
      // From its own corner, which is above the table's: it runs up behind the
      // header.
      const from = lamp.getBoundingClientRect();
      lamp.style.setProperty("--lamp-x", `${Math.round(x - from.x)}px`);
      lamp.style.setProperty("--lamp-y", `${Math.round(y - from.y)}px`);
    };
    // It glides to the next player, but it does not chase a window being resized.
    lamp.dataset.gliding = "";
    aim();
    let width = table.clientWidth;
    let height = table.clientHeight;
    const observer = new ResizeObserver(() => {
      if (table.clientWidth === width && table.clientHeight === height) return;
      width = table.clientWidth;
      height = table.clientHeight;
      delete lamp.dataset.gliding;
      aim();
    });
    observer.observe(table);
    return () => observer.disconnect();
  }, [key]);

  return (
    <div aria-hidden className="table-light" ref={ref}>
      <span />
    </div>
  );
};
