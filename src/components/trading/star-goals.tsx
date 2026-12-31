import { StarIcon } from "lucide-react";
import type { Goals } from "@/levels/level";
import { formatAmount, formatShare } from "@/lib/format";

const CELL = "flex flex-col items-center gap-1 px-2 py-3 text-center";

/** Shows what each number of stars takes, and the loss that fails the level. */
export function StarGoals({ goals }: { goals: Goals }) {
  const cells = [
    { stars: 1, share: goals.oneStar },
    { stars: 2, share: goals.twoStars },
    { stars: 3, share: goals.threeStars },
  ];
  return (
    <ul className="grid grid-cols-4 divide-x border bg-card text-base leading-6 tabular-nums">
      {cells.map(({ stars, share }) => (
        <li key={stars} className={CELL}>
          <span
            role="img"
            aria-label={stars === 1 ? "1 star" : `${stars} stars`}
            className="flex h-6 items-center gap-1"
          >
            {[1, 2, 3].slice(0, stars).map((place) => (
              <StarIcon key={place} aria-hidden className="size-4.5 fill-star stroke-star" />
            ))}
          </span>
          {formatShare(share)} of reference
        </li>
      ))}
      <li className={CELL}>
        <span>Maximum loss</span>
        {formatAmount(goals.maximumLoss)}
      </li>
    </ul>
  );
}
