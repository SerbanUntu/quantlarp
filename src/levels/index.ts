import { level1 } from "@/levels/1/level";
import { level2 } from "@/levels/2/level";
import { level3 } from "@/levels/3/level";
import { level4 } from "@/levels/4/level";
import { level5 } from "@/levels/5/level";
import { level6 } from "@/levels/6/level";
import { level7 } from "@/levels/7/level";
import { level8 } from "@/levels/8/level";
import { level9 } from "@/levels/9/level";
import { level10 } from "@/levels/10/level";
import { level11 } from "@/levels/11/level";
import { level12 } from "@/levels/12/level";
import type { Level } from "@/levels/level";

export const LEVELS: readonly Level[] = [
  level1,
  level2,
  level3,
  level4,
  level5,
  level6,
  level7,
  level8,
  level9,
  level10,
  level11,
  level12,
];

/** Finds a level by its number. */
export function findLevel(number: number): Level | undefined {
  return LEVELS.find((level) => level.number === number);
}
