"use client";

import { BotLevel } from "@/components/trading/bot-level";
import { ManualLevel } from "@/components/trading/manual-level";
import { findLevel } from "@/levels";

/** Picks the right screen for a level. */
export function LevelScreen({ number }: { number: number }) {
  const level = findLevel(number);
  if (!level) return null;
  return level.mode === "manual" ? <ManualLevel level={level} /> : <BotLevel level={level} />;
}
