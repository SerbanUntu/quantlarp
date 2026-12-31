"use client";

import { ArrowRightIcon, CodeIcon, HandIcon } from "lucide-react";
import Link from "next/link";
import { StarRow } from "@/components/layout/star-row";
import { useProgress } from "@/progress/use-progress";

interface Props {
  levels: readonly {
    readonly number: number;
    readonly title: string;
    readonly topic: string;
    readonly mode: "manual" | "bot";
  }[];
}

/** Lists all levels with the best stars earned so far. */
export function LevelList({ levels }: Props) {
  const { stars } = useProgress();
  return (
    <ol className="mt-10 border bg-card">
      {levels.map(({ number, title, topic, mode }) => (
        <li key={number} className="border-b last:border-b-0">
          <Link
            href={`/levels/${number}`}
            className="group grid grid-cols-[3.5rem_1fr_9rem_6rem_1.5rem] items-center gap-4 px-5 py-4 outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <span className="figures text-2xl text-muted-foreground">{number}</span>
            <span>
              <span className="block text-lg font-semibold">{title}</span>
              <span className="block text-sm text-muted-foreground">{topic}</span>
            </span>
            <span className="flex items-center gap-2 text-sm">
              {mode === "manual" ? (
                <HandIcon className="size-4" aria-hidden />
              ) : (
                <CodeIcon className="size-4" aria-hidden />
              )}
              {mode === "manual" ? "Manual trading" : "Python bot"}
            </span>
            <StarRow stars={stars.of(number)} />
            <ArrowRightIcon
              aria-hidden
              className="size-4 text-muted-foreground group-hover:text-foreground"
            />
          </Link>
        </li>
      ))}
    </ol>
  );
}
