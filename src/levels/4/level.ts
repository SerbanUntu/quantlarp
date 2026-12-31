import type { Venue } from "@/domain/instrument";
import type { Level } from "@/levels/level";
import { middleFor, moveTo, PositionKeeper } from "@/levels/orders";
import type { SimulatedTrader } from "@/market/market";
import type { MarketView, PlayerAction, Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, NoiseTrader, RandomWalk } from "@/market/traders";

const LINER = "HRBR";
const TUG = "TUGW";
const LINER_VENUE: Venue = { exchange: "MAIN", symbol: LINER };
const TUG_VENUE: Venue = { exchange: "MAIN", symbol: TUG };
const TICKS = 3000;
const LINER_LIMIT = 40;
const TUG_LIMIT = 100;

class TugValue implements SimulatedTrader {
  readonly name = "tug value";
  value: number;
  private readonly seen: number[] = [];
  private own = 0;

  constructor(
    private readonly random: SeededRandom,
    private readonly liner: RandomWalk,
    private readonly start: number,
    private readonly lag: number,
    private readonly strength: number,
  ) {
    this.value = start;
  }

  act(): void {
    this.seen.push(this.liner.value);
    const first = this.seen[0] ?? 1;
    const known = this.seen.at(-1 - this.lag) ?? first;
    this.own += this.random.normal() * 1.1;
    this.value = this.start * (1 + this.strength * (known / first - 1)) + this.own;
  }
}

const LONGEST_LAG = 16;
const LEARN_TICKS = 150;

class Reference implements Strategy {
  private readonly keeper = new PositionKeeper();
  private readonly liner: number[] = [];
  private readonly tug: number[] = [];
  private lag = 0;
  private strength = 0;

  decide(view: MarketView): PlayerAction[] {
    const liner = middleFor(view, LINER);
    const tug = middleFor(view, TUG);
    if (liner === null || tug === null) return [];
    this.liner.push(liner);
    this.tug.push(tug);
    if (this.liner.length < LEARN_TICKS) return [];
    if (this.lag === 0 || view.tick % 150 === 0) this.learn();
    const before = this.liner.at(-1 - this.lag) ?? liner;
    const expected = this.strength * (liner - before);
    if (Math.abs(expected) < 7) return [];
    return this.keeper.move(view, TUG_VENUE, Math.sign(expected) * TUG_LIMIT);
  }

  private learn(): void {
    let best = 0;
    for (let lag = 1; lag <= LONGEST_LAG; lag++) {
      let together = 0;
      let alone = 0;
      for (let index = lag + 1; index < this.tug.length; index++) {
        const cause = (this.liner[index - lag] ?? 0) - (this.liner[index - lag - 1] ?? 0);
        const effect = (this.tug[index] ?? 0) - (this.tug[index - 1] ?? 0);
        together += cause * effect;
        alone += cause * cause;
      }
      if (together <= best) continue;
      best = together;
      this.lag = lag;
      this.strength = together / alone;
    }
  }
}

class TradeTheGap implements Strategy {
  private average: number | null = null;

  decide(view: MarketView): PlayerAction[] {
    const liner = middleFor(view, LINER);
    const tug = middleFor(view, TUG);
    if (liner === null || tug === null) return [];
    const gap = liner - tug;
    this.average = this.average === null ? gap : this.average * 0.99 + gap * 0.01;
    const extra = gap - this.average;
    if (Math.abs(extra) < 50) return [];
    const side = Math.sign(extra);
    return [
      ...moveTo(view, LINER_VENUE, -side * LINER_LIMIT),
      ...moveTo(view, TUG_VENUE, side * LINER_LIMIT),
    ];
  }
}

const STARTER = `class Trader:
    def __init__(self):
        self.average = None

    def run(self, state):
        liner = state.books["HRBR"]
        tug = state.books["TUGW"]
        liner_price = (liner.best_bid + liner.best_ask) / 2
        tug_price = (tug.best_bid + tug.best_ask) / 2

        gap = liner_price - tug_price
        if self.average is None:
            self.average = gap
        self.average = 0.99 * self.average + 0.01 * gap

        if gap > self.average + 0.50:
            targets = {"HRBR": -40, "TUGW": 40}
        elif gap < self.average - 0.50:
            targets = {"HRBR": 40, "TUGW": -40}
        else:
            return []

        return [
            Order(symbol, None, target - state.position[symbol])
            for symbol, target in targets.items()
        ]
`;

export const level4: Level = {
  number: 4,
  title: "Harbour Traffic",
  topic: "Two related stocks",
  mode: "bot",
  briefing: [
    "Harbour Lines (HRBR) runs container ships. Tugwell Towing (TUGW) pulls them into port. When shipping does well, both companies do well.",
    "The starting bot expects the gap between the two prices to return to its average. The two stocks are certainly related, but perhaps not in that way.",
    "You can hold or be short up to 40 shares of HRBR and up to 100 shares of TUGW. Orders reach the market one tick later.",
  ],
  hints: [
    "Draw or print both prices over a stretch of 50 ticks instead of the whole session. Do they turn at the same moment?",
    "One of the two is watched by everybody. The traders in the other one need some time to look at it and change their prices.",
  ],
  solution:
    "HRBR moves first and TUGW follows a fixed number of ticks later. The number differs between markets, from 5 to 11. Compare the changes of TUGW with older changes of HRBR to find it, and to see how strongly TUGW reacts.",
  panels: ["chart"],
  ticks: TICKS,
  tickMillis: 0,
  opensAt: 9 * 3600,
  secondsPerTick: 9,
  candleTicks: 20,
  smallestReference: 60_000,
  goals: { oneStar: 0.25, twoStars: 0.5, threeStars: 0.75, maximumLoss: 50_000 },
  starterCode: STARTER,
  debrief: {
    mechanism: [
      "Every change in the price of Harbour Lines showed up in Tugwell Towing a few ticks later, multiplied by a fixed strength. The delay was between 5 and 11 ticks and stayed the same for a whole session.",
      "The market maker in Tugwell Towing based its prices on Harbour Lines, but it was slow to look. Until it did, its prices were out of date, and anybody who had seen the larger stock move knew where they were going.",
      "The gap between the two prices was a trap. Both the strength of the reaction and Tugwell's own small moves made it wander without a level to return to.",
    ],
    realWorld: [
      "This is called a lead-lag relation. It appears between large and small companies of one industry, between a future and the stocks behind it, and between exchanges in different places.",
      "In practice the delay is measured in microseconds to minutes, and firms compete on speed to use it. That is why trading systems are designed around the time between seeing a price and reacting to it.",
    ],
    takeaway:
      "When two prices are related, ask which one learns first before asking whether the gap between them is too wide.",
  },
  createMarket(random) {
    const linerStart = 12_000 + random.integer(-20, 20) * 50;
    const tugStart = 4_000 + random.integer(-20, 20) * 20;
    const liner = new RandomWalk(random.fork("liner"), 10, linerStart);
    const lag = random.integer(5, 11);
    const tug = new TugValue(random.fork("tug"), liner, tugStart, lag, random.between(1, 1.6));
    return {
      instruments: [
        { symbol: LINER, name: "Harbour Lines", kind: "stock", positionLimit: LINER_LIMIT },
        { symbol: TUG, name: "Tugwell Towing", kind: "stock", positionLimit: TUG_LIMIT },
      ],
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0, makerFee: 0, delayTicks: 1 }],
      venues: [LINER_VENUE, TUG_VENUE],
      startPrices: { [LINER]: linerStart, [TUG]: tugStart },
      traders: [
        liner,
        tug,
        new MarketMaker({
          name: "liner maker",
          venue: LINER_VENUE,
          random: random.fork("liner maker"),
          value: () => liner.value,
          halfSpread: 3,
          levels: 3,
          step: 2,
          size: [60, 120],
          skewPerUnit: 0.002,
          renewChance: 0.5,
        }),
        new MarketMaker({
          name: "tug maker",
          venue: TUG_VENUE,
          random: random.fork("tug maker"),
          value: () => tug.value,
          halfSpread: 2,
          levels: 4,
          step: 1,
          size: [60, 120],
          skewPerUnit: 0.001,
          renewChance: 0.5,
        }),
        new NoiseTrader({
          name: "liner crowd",
          venue: LINER_VENUE,
          random: random.fork("liner crowd"),
          chance: 0.5,
          size: [5, 40],
        }),
        new NoiseTrader({
          name: "tug crowd",
          venue: TUG_VENUE,
          random: random.fork("tug crowd"),
          chance: 0.2,
          size: [5, 40],
        }),
      ],
      warmupTicks: 100,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new TradeTheGap(),
};
