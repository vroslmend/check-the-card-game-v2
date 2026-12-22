"use client";

import React from "react";

export interface HandGridProps {
  numItems: number;
  /** own: the hand in front of you. band: one of the hands across the table. */
  size: "own" | "band";
  children: React.ReactNode;
}

export const HandGrid = ({ numItems, size, children }: HandGridProps) => {
  // 2x2 for the standard four-card hand; grows a column per two extra cards
  // (penalty cards from failed match attempts). The floor is one column, not
  // two: a hand collapsed to a single vertical pair keeps its vertical shape
  // instead of re-wrapping into a row.
  const numColumns = Math.max(1, Math.ceil(numItems / 2));

  return (
    <div
      className="table-hand"
      data-size={size}
      style={{ "--columns": numColumns } as React.CSSProperties}
    >
      {children}
    </div>
  );
};
