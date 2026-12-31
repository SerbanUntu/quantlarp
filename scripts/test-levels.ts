import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { findLevel, LEVELS } from "@/levels";
import type { Level } from "@/levels/level";
import type { Strategy } from "@/market/market-view";
import { SeededRandom } from "@/market/random";
import { playReference, playStrategy, SUBMIT_MARKETS, scoreSubmission } from "@/scoring/session";

const SEEDS = 200;
const SEEDS_PER_JOB = 20;
const SLOW_MANUAL_TICKS = 6;
const SLOW_BOT_TICKS = 1;
const PLAYERS = ["nothing", "simple", "reference", "slower reference"] as const;

type Player = (typeof PLAYERS)[number];

interface Job {
  readonly level: number;
  readonly firstSeed: number;
}

interface Outcome {
  readonly level: number;
  readonly player: Player;
  readonly profit: number;
  readonly share: number;
  readonly stars: number;
  readonly brokeLossLimit: boolean;
}

class DoNothing implements Strategy {
  decide(): [] {
    return [];
  }
}

function playSeed(level: Level, seed: string): Outcome[] {
  const slowTicks = level.mode === "manual" ? SLOW_MANUAL_TICKS : SLOW_BOT_TICKS;
  const reference = playReference(level, seed);
  const again = level.createReference(new SeededRandom(seed).fork("reference"));
  const sessions = {
    nothing: playStrategy(level, seed, new DoNothing()),
    simple: playStrategy(level, seed, level.createSimple()),
    reference,
    "slower reference": playStrategy(level, seed, again, slowTicks),
  };
  return PLAYERS.map((player) => {
    const { profit, share, stars, brokeLossLimit } = sessions[player].result(reference);
    return { level: level.number, player, profit, share, stars, brokeLossLimit };
  });
}

function scoreTogether(level: Level, outcomes: readonly Outcome[]): Outcome[] {
  return PLAYERS.flatMap((player) => {
    const own = outcomes.filter((outcome) => outcome.player === player);
    return own.map((outcome, index) => {
      const first = index - (index % SUBMIT_MARKETS);
      return { ...outcome, ...scoreSubmission(level, own.slice(first, first + SUBMIT_MARKETS)) };
    });
  });
}

function runJob({ level: number, firstSeed }: Job): Outcome[] {
  const level = findLevel(number);
  if (!level) throw new Error(`Unknown level ${number}`);
  const outcomes = Array.from({ length: SEEDS_PER_JOB }, (_, index) =>
    playSeed(level, `test-${firstSeed + index}`),
  ).flat();
  return level.mode === "bot" ? scoreTogether(level, outcomes) : outcomes;
}

function runInWorkers(jobs: Job[]): Promise<Outcome[]> {
  const outcomes: Outcome[] = [];
  const workers = Math.min(jobs.length, Math.max(1, availableParallelism() - 2));
  const runOne = () =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url));
      const next = () => {
        const job = jobs.shift();
        if (job) worker.postMessage(job);
        else worker.terminate().then(() => resolve(), reject);
      };
      worker.on("message", (done: Outcome[]) => {
        outcomes.push(...done);
        next();
      });
      worker.on("error", reject);
      next();
    });
  return Promise.all(Array.from({ length: workers }, runOne)).then(() => outcomes);
}

function median(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
}

function shareWithStars(outcomes: readonly Outcome[], least: number): number {
  return outcomes.filter(({ stars }) => stars >= least).length / outcomes.length;
}

function findProblems(level: number, of: (player: Player) => readonly Outcome[]): string[] {
  const rules: [boolean, string][] = [
    [shareWithStars(of("nothing"), 1) === 0, "doing nothing earns stars"],
    [shareWithStars(of("simple"), 1) <= 0.2, "the simple bot earns stars too often"],
    [shareWithStars(of("simple"), 3) <= 0.03, "the simple bot earns three stars too often"],
    [shareWithStars(of("reference"), 3) >= 0.95, "the reference misses three stars too often"],
    [shareWithStars(of("slower reference"), 2) >= 0.8, "a slower reference misses two stars"],
  ];
  return rules.filter(([holds]) => !holds).map(([, text]) => `Level ${level}: ${text}`);
}

async function main(): Promise<void> {
  const chosen = process.argv.slice(2).map(Number);
  const levels = LEVELS.map(({ number }) => number).filter(
    (number) => chosen.length === 0 || chosen.includes(number),
  );
  const jobs = levels.flatMap((level) =>
    Array.from({ length: SEEDS / SEEDS_PER_JOB }, (_, index) => ({
      level,
      firstSeed: index * SEEDS_PER_JOB,
    })),
  );
  const outcomes = await runInWorkers(jobs);
  const rows: object[] = [];
  const problems: string[] = [];
  for (const level of levels) {
    const of = (player: Player) =>
      outcomes.filter((outcome) => outcome.level === level && outcome.player === player);
    for (const player of PLAYERS) {
      const profits = of(player).map(({ profit }) => profit / 100);
      rows.push({
        level,
        player,
        medianProfit: Math.round(median(profits)),
        worstProfit: Math.round(Math.min(...profits)),
        medianShare: Number(median(of(player).map(({ share }) => share)).toFixed(2)),
        stars: [1, 2, 3].map((least) => shareWithStars(of(player), least).toFixed(2)).join(" / "),
      });
    }
    problems.push(...findProblems(level, of));
  }
  console.table(rows);
  for (const problem of problems) console.error(problem);
  process.exitCode = problems.length > 0 ? 1 : 0;
}

if (isMainThread) await main();
else parentPort?.on("message", (job: Job) => parentPort?.postMessage(runJob(job)));
