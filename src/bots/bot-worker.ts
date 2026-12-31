import type { PyodideInterface } from "pyodide";
import type { BotReply, BotRequest, BotRun } from "@/bots/messages";
import { PYTHON_API } from "@/bots/python-api";
import { BotError, PythonBot } from "@/bots/python-bot";
import { findLevel } from "@/levels";
import type { Level } from "@/levels/level";
import { CandleBuilder } from "@/market/candles";
import { Session } from "@/scoring/session";

const PYTHON_URL = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
const PROGRESS_MILLIS = 100;
const MOST_LINES = 500;

const output: string[] = [];

function reply(message: BotReply): void {
  self.postMessage(message);
}

function passAsModuleWorker(): void {
  Object.assign(self, {
    importScripts: () => {
      throw new TypeError("Scripts can only be imported as modules");
    },
  });
}

async function loadPython(): Promise<PyodideInterface> {
  passAsModuleWorker();
  const { loadPyodide } = await import(
    /* turbopackIgnore: true */ /* webpackIgnore: true */ `${PYTHON_URL}pyodide.mjs`
  );
  const python: PyodideInterface = await loadPyodide({ indexURL: PYTHON_URL });
  const write = (line: string) => {
    if (output.length < MOST_LINES) output.push(line);
    else if (output.length === MOST_LINES) output.push("The rest of the output is left out.");
  };
  python.setStdout({ batched: write });
  python.setStderr({ batched: write });
  python.runPython(PYTHON_API);
  return python;
}

function playMarket(
  python: PyodideInterface,
  level: Level,
  code: string,
  seed: string,
  onProgress: (part: number) => void,
): BotRun {
  output.length = 0;
  const bot = new PythonBot(python, code, level.showsBrokers ?? false);
  const session = new Session(level, seed);
  const { market } = session;
  const candles = market.venues.map(
    (venue) => [venue.symbol, new CandleBuilder(market, venue, level.candleTicks, 0)] as const,
  );
  const positions = Object.fromEntries(
    market.instruments.map(
      ({ symbol }) => [symbol, [market.account.positionIn(symbol)] as number[]] as const,
    ),
  );
  let seenTrades = 0;
  let lastReport = Date.now();
  while (!session.isOver) {
    const own = market.account.trades.slice(seenTrades);
    seenTrades = market.account.trades.length;
    for (const action of bot.decide(market.view(), own)) market.send(action);
    session.step();
    for (const [symbol, values] of Object.entries(positions)) {
      values.push(market.account.positionIn(symbol));
    }
    if (Date.now() - lastReport > PROGRESS_MILLIS) {
      lastReport = Date.now();
      onProgress(market.tick / market.ticks);
    }
  }
  for (const [, builder] of candles) builder.extend();
  return {
    result: session.result(),
    candles: Object.fromEntries(
      candles.map(([symbol, builder]) => [symbol, builder.candles] as const),
    ),
    positions,
    output: [...output],
    rejected: market.rejections.length,
  };
}

const python = loadPython();
python.then(
  () => reply({ kind: "ready" }),
  (error) => reply({ kind: "failed", reason: `Python could not start. ${error}`, output: [] }),
);

self.addEventListener("message", async ({ data }: MessageEvent<BotRequest>) => {
  const level = findLevel(data.level);
  if (!level) return;
  try {
    const ready = await python;
    await ready.loadPackagesFromImports(data.code);
    const runs = data.seeds.map((seed, index) =>
      playMarket(ready, level, data.code, seed, (part) =>
        reply({ kind: "progress", done: (index + part) / data.seeds.length }),
      ),
    );
    reply({ kind: "finished", runs });
  } catch (error) {
    const reason = error instanceof BotError ? error.message : `The game failed: ${error}`;
    reply({ kind: "failed", reason, output: [...output] });
  }
});
