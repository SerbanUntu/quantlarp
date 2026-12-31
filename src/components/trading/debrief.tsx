"use client";

import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import { LineChart } from "@/components/charts/line-chart";
import { StarRow } from "@/components/layout/star-row";
import { StarGoals } from "@/components/trading/star-goals";
import { Button } from "@/components/ui/button";
import { LEVELS } from "@/levels";
import type { Level } from "@/levels/level";
import { formatProfit, formatShare } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SessionResult, Stars } from "@/scoring/session";

interface Props {
  level: Level;
  stars: Stars;
  share: number;
  shown: SessionResult;
  children?: ReactNode;
  onRetry: () => void;
  retryLabel: string;
}

const VERDICTS: Record<Stars, string> = {
  0: "Not this time",
  1: "You are on to something",
  2: "Strong session",
  3: "You read this market like the reference bot",
};

function Figure({ name, cents }: { name: string; cents: number }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{name}</dt>
      <dd
        className={cn(
          "figures text-lg",
          cents > 0 && "text-rise-ink",
          cents < 0 && "text-fall-ink",
        )}
      >
        {formatProfit(cents)}
      </dd>
    </div>
  );
}

/** Shows how an attempt went and, on request, explains the hidden mechanism. */
export function Debrief(props: Props) {
  const { level, stars, share, shown, children, onRetry, retryLabel } = props;
  const [isRevealed, setIsRevealed] = useState(false);
  const next = LEVELS.find(({ number }) => number === level.number + 1);
  const lines = useMemo(
    () => [
      { name: "You", colour: "line" as const, values: shown.profits },
      { name: "Reference bot", colour: "line-quiet" as const, values: shown.referenceProfits },
    ],
    [shown],
  );
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-10">
      <div className="flex flex-col gap-3">
        <StarRow stars={stars} className="size-9" />
        <h1 className="text-3xl font-semibold tracking-tight">
          {shown.brokeLossLimit ? "You hit the loss limit" : VERDICTS[stars]}
        </h1>
        <p className="text-muted-foreground">
          {share < 0
            ? "You ended with a loss."
            : `You earned ${formatShare(share)} of the reference bot's profit.`}
        </p>
      </div>
      <StarGoals goals={level.goals} />
      {children}
      <dl className="grid grid-cols-5 gap-4 border-y py-4">
        <Figure name="Your profit" cents={shown.profit} />
        <Figure name="Reference bot's profit" cents={shown.referenceProfit} />
        <Figure name="From the spread" cents={shown.parts.spread} />
        <Figure name="From price moves" cents={shown.parts.priceMoves} />
        <Figure name="Fees" cents={shown.parts.fees} />
      </dl>
      <div className="flex h-64 border bg-card">
        <LineChart level={level} lines={lines} format={formatProfit} />
      </div>
      {isRevealed ? (
        <div className="grid grid-cols-2 gap-8 leading-relaxed">
          <section className="flex flex-col gap-3">
            <h2 className="font-semibold">What was going on</h2>
            {level.debrief.mechanism.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </section>
          <section className="flex flex-col gap-3">
            <h2 className="font-semibold">In real markets</h2>
            {level.debrief.realWorld.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <p className="border-t pt-3 font-medium">{level.debrief.takeaway}</p>
          </section>
        </div>
      ) : (
        <div className="flex items-center gap-4 border bg-card p-4">
          <p className="flex-1 text-sm">
            The explanation gives away how this level works. Leave it closed if you want another try
            first.
          </p>
          <Button variant="outline" onClick={() => setIsRevealed(true)}>
            Reveal the mechanism
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        <Button onClick={onRetry}>{retryLabel}</Button>
        {next && (
          <Button variant="outline" asChild>
            <Link href={`/levels/${next.number}`}>Next: {next.title}</Link>
          </Button>
        )}
        <Button variant="ghost" asChild>
          <Link href="/">All levels</Link>
        </Button>
      </div>
    </div>
  );
}
