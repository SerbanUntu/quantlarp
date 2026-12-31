import { level1 } from "@/levels/1/level";
import { level2 } from "@/levels/2/level";
import { level3 } from "@/levels/3/level";
import type { Level } from "@/levels/level";

export const LEVELS: readonly Level[] = [level1, level2, level3];

/** Finds a level by its number. */
export function findLevel(number: number): Level | undefined {
  return LEVELS.find((level) => level.number === number);
}
