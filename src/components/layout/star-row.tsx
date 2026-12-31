import { StarIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  stars: number;
  className?: string;
}

/** Shows zero to three filled stars. */
export function StarRow({ stars, className }: Props) {
  return (
    <span role="img" aria-label={`${stars} of 3 stars`} className="flex gap-1">
      {[1, 2, 3].map((place) => (
        <StarIcon
          key={place}
          aria-hidden
          className={cn(
            "size-5",
            place <= stars ? "fill-star stroke-star" : "fill-none stroke-input",
            className,
          )}
        />
      ))}
    </span>
  );
}
