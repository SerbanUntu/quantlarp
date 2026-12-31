"use client";

import { StarIcon } from "lucide-react";
import { useProgress } from "@/progress/use-progress";

/** Shows how many stars were earned out of all possible ones. */
export function TotalStars({ levels }: { levels: readonly number[] }) {
  const { stars } = useProgress();
  const total = levels.reduce((sum, level) => sum + stars.of(level), 0);
  return (
    <span className="flex items-center gap-1.5 text-sm">
      <StarIcon className="size-4 fill-star stroke-star" aria-hidden />
      <span className="figures">
        {total}/{levels.length * 3}
      </span>
      <span className="sr-only">stars earned</span>
    </span>
  );
}
