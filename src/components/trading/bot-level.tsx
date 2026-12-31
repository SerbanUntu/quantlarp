"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type BotOutcome, BotRunner } from "@/bots/bot-runner";
import type { BotRun } from "@/bots/messages";
import { LineChart } from "@/components/charts/line-chart";
import { PriceChart } from "@/components/charts/price-chart";
import { Panel } from "@/components/layout/panel";
import { BotGuide } from "@/components/trading/bot-guide";
import { Briefing } from "@/components/trading/briefing";
import { Debrief } from "@/components/trading/debrief";
import { MarketPicker } from "@/components/trading/market-picker";
import { PythonEditor } from "@/components/trading/python-editor";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Level } from "@/levels/level";
import { formatPosition, formatProfit, formatShare } from "@/lib/format";
import { useIsMounted } from "@/lib/use-is-mounted";
import { progressStore } from "@/progress/progress-store";
import { useProgress } from "@/progress/use-progress";
import { PRACTISE_MARKETS, SUBMIT_MARKETS, scoreSubmission } from "@/scoring/session";

type Tab = "briefing" | "code" | "guide";

type Practice =
  | { readonly kind: "finished"; readonly run: BotRun; readonly place: number }
  | { readonly kind: "failed"; readonly reason: string; readonly output: readonly string[] };

function readPractice(outcome: BotOutcome, place: number): Practice {
  if (outcome.kind === "failed") return outcome;
  const run = outcome.runs[0];
  return run ? { kind: "finished", run, place } : { kind: "failed", reason: "No run", output: [] };
}

function PracticeResult({ level, run, place }: { level: Level; run: BotRun; place: number }) {
  const { result, candles, positions } = run;
  const symbols = Object.keys(positions);
  const [chosen, setChosen] = useState(symbols[0]);
  const symbol = symbols.find((candidate) => candidate === chosen) ?? symbols[0] ?? "";
  const trades = useMemo(
    () => result.trades.filter((trade) => trade.symbol === symbol),
    [result, symbol],
  );
  const profitLines = useMemo(
    () => [
      { name: "Your bot", colour: "line" as const, values: result.profits },
      { name: "Reference bot", colour: "line-quiet" as const, values: result.referenceProfits },
    ],
    [result],
  );
  const positionLines = useMemo(
    () => [{ name: symbol, colour: "line" as const, values: positions[symbol] ?? [] }],
    [positions, symbol],
  );
  return (
    <>
      <Panel
        title={`${symbol} on practise market ${place}`}
        className="flex-[5]"
        aside={
          symbols.length > 1 ? (
            <ToggleGroup
              type="single"
              size="sm"
              spacing={1}
              aria-label="Instrument"
              value={symbol}
              onValueChange={(next) => next && setChosen(next)}
            >
              {symbols.map((option) => (
                <ToggleGroupItem key={option} value={option} className="h-6 text-xs">
                  {option}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          ) : (
            <span className="text-xs text-muted-foreground">Arrows show what your bot traded</span>
          )
        }
      >
        <PriceChart
          level={level}
          candles={candles[symbol] ?? []}
          trades={trades}
          version={place}
          showAll
          key={`${symbol} ${result.seed} ${result.profit}`}
        />
      </Panel>
      <Panel title="Position" className="flex-[2]">
        <LineChart level={level} lines={positionLines} format={formatPosition} />
      </Panel>
      <Panel
        title="Profit"
        className="flex-[3]"
        aside={
          <span className="text-xs text-muted-foreground">
            {result.brokeLossLimit
              ? "Stopped at the loss limit"
              : `${formatShare(result.share)} of the reference bot, ${result.trades.length} trades`}
          </span>
        }
      >
        <LineChart level={level} lines={profitLines} format={formatProfit} />
      </Panel>
    </>
  );
}

function SubmissionTable({ level, runs }: { level: Level; runs: readonly BotRun[] }) {
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">
        Your bot played {runs.length} markets it had never seen. The middle result counts, which is
        the one shown below.
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-1.5 font-normal">Market</th>
            <th className="text-right font-normal">Your bot</th>
            <th className="text-right font-normal">Reference bot</th>
            <th className="text-right font-normal">Share</th>
          </tr>
        </thead>
        <tbody>
          {runs.map(({ result }, index) => (
            <tr key={result.seed} className="border-b">
              <td className="py-1.5">
                {index + 1}
                {result.brokeLossLimit && ", stopped at the loss limit"}
              </td>
              <td className="figures text-right">{formatProfit(result.profit)}</td>
              <td className="figures text-right">{formatProfit(result.referenceProfit)}</td>
              <td className="figures text-right">
                {formatShare(scoreSubmission(level, [result]).share)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function middleRun(level: Level, runs: readonly BotRun[]): BotRun | undefined {
  const { share } = scoreSubmission(
    level,
    runs.map(({ result }) => result),
  );
  return runs.find(({ result }) => scoreSubmission(level, [result]).share === share);
}

/** A level that is played by writing a bot, from the briefing to the debrief. */
export function BotLevel({ level }: { level: Level }) {
  const isMounted = useIsMounted();
  const progress = useProgress();
  const code = progress.code[level.number] ?? level.starterCode ?? "";
  const [tab, setTab] = useState<Tab>("briefing");
  const [isReady, setIsReady] = useState(false);
  const [running, setRunning] = useState<"practice" | "submit" | null>(null);
  const [done, setDone] = useState(0);
  const [place, setPlace] = useState(1);
  const [practice, setPractice] = useState<Practice | null>(null);
  const [submission, setSubmission] = useState<readonly BotRun[] | null>(null);
  const runner = useRef<BotRunner | null>(null);

  useEffect(() => {
    const current = new BotRunner(setIsReady);
    runner.current = current;
    current.prepare();
    return () => current.dispose();
  }, []);

  const run = async (kind: "practice" | "submit", seeds: readonly string[]) => {
    if (!runner.current) return null;
    setRunning(kind);
    setDone(0);
    const outcome = await runner.current.run({ level: level.number, code, seeds }, setDone);
    setRunning(null);
    return outcome;
  };

  const startPractice = async () => {
    if (tab === "briefing") setTab("code");
    const outcome = await run("practice", [`practice-${place}`]);
    if (outcome) setPractice(readPractice(outcome, place));
  };

  const submit = async () => {
    const seeds = Array.from({ length: SUBMIT_MARKETS }, () => crypto.randomUUID());
    const outcome = await run("submit", seeds);
    if (!outcome) return;
    if (outcome.kind === "failed") {
      setPractice(outcome);
      return;
    }
    const results = outcome.runs.map(({ result }) => result);
    progressStore.raiseStars(level.number, scoreSubmission(level, results).stars);
    setSubmission(outcome.runs);
  };

  const middle = submission ? middleRun(level, submission) : undefined;
  if (submission && middle) {
    const results = submission.map(({ result }) => result);
    return (
      <Debrief
        level={level}
        {...scoreSubmission(level, results)}
        shown={middle.result}
        onRetry={() => setSubmission(null)}
        retryLabel="Improve the bot"
      >
        <SubmissionTable level={level} runs={submission} />
      </Debrief>
    );
  }

  const output = practice?.kind === "finished" ? practice.run.output : (practice?.output ?? []);
  return (
    <div className="flex h-[calc(100vh-3rem)] min-h-[720px] flex-col gap-px bg-border">
      <div className="flex h-12 shrink-0 items-center gap-4 bg-card px-4">
        <h1 className="mr-auto font-semibold">
          <span className="figures mr-2 font-normal text-muted-foreground">{level.number}</span>
          {level.title}
        </h1>
        {running ? (
          <>
            <progress
              aria-label="Bot progress"
              className="h-1 w-48 appearance-none [&::-moz-progress-bar]:bg-foreground [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-foreground"
              value={done}
            />
            <span className="text-sm text-muted-foreground">
              {isReady ? "Running" : "Downloading Python"}
            </span>
            <Button variant="outline" onClick={() => runner.current?.stop()}>
              Stop
            </Button>
          </>
        ) : (
          <>
            <MarketPicker market={place} markets={PRACTISE_MARKETS} onChange={setPlace} />
            <Button variant="outline" onClick={startPractice}>
              Run
            </Button>
            <Button onClick={submit}>Submit</Button>
          </>
        )}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-px">
        <section className="flex min-h-0 min-w-0 flex-col bg-card">
          <div className="flex h-11 shrink-0 items-center justify-between border-b px-3">
            <ToggleGroup
              type="single"
              spacing={1}
              size="sm"
              aria-label="Section"
              value={tab}
              onValueChange={(next) => next && setTab(next as Tab)}
            >
              <ToggleGroupItem value="briefing">Briefing</ToggleGroupItem>
              <ToggleGroupItem value="code">Code</ToggleGroupItem>
              <ToggleGroupItem value="guide">Guide</ToggleGroupItem>
            </ToggleGroup>
            {tab === "code" && (
              <div className="flex items-center gap-1">
                <Toggle
                  size="sm"
                  pressed={progress.usesVim}
                  onPressedChange={(usesVim) => progressStore.saveUsesVim(usesVim)}
                >
                  Vim
                </Toggle>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={code === level.starterCode}
                  onClick={() => {
                    const isSure = window.confirm("Replace your code with the starting code?");
                    if (isSure) progressStore.saveCode(level.number, level.starterCode ?? "");
                  }}
                >
                  Reset
                </Button>
              </div>
            )}
          </div>
          {tab === "briefing" && (
            <div className="min-h-0 flex-1 overflow-y-auto p-6">
              <Briefing level={level}>
                <Button className="self-start" onClick={() => setTab("code")}>
                  Open editor
                </Button>
              </Briefing>
            </div>
          )}
          {tab === "guide" && (
            <div className="min-h-0 flex-1 overflow-y-auto p-6">
              <BotGuide showsBrokers={level.showsBrokers ?? false} />
            </div>
          )}
          {tab === "code" && isMounted && (
            <PythonEditor
              code={code}
              usesVim={progress.usesVim}
              onChange={(next) => progressStore.saveCode(level.number, next)}
            />
          )}
          {tab === "code" && practice && (practice.kind === "failed" || output.length > 0) && (
            <div className="max-h-[35%] shrink-0 overflow-y-auto border-t p-3">
              {practice.kind === "failed" && (
                <p role="alert" className="mb-2 text-sm text-destructive">
                  {practice.reason}
                </p>
              )}
              <pre className="font-mono text-xs whitespace-pre-wrap">{output.join("\n")}</pre>
            </div>
          )}
        </section>
        <div className="flex min-h-0 min-w-0 flex-col gap-px">
          {practice?.kind === "finished" ? (
            <>
              {practice.run.rejected > 0 && (
                <p className="bg-card px-3 py-2 text-xs text-destructive">
                  {practice.run.rejected} orders were rejected because of the position limit.
                </p>
              )}
              <PracticeResult level={level} run={practice.run} place={practice.place} />
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center bg-card p-10">
              <p className="max-w-sm text-center text-muted-foreground">
                Run your bot to see your profit on practise markets. Only submitting earns stars.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
