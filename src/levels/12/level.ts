import type { Venue } from "@/domain/instrument";
import type { Level } from "@/levels/level";
import { middleFor, moveTo, PositionKeeper } from "@/levels/orders";
import type { Desk, SimulatedTrader } from "@/market/market";
import type { MarketView, PlayerAction, Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, NoiseTrader, RandomWalk } from "@/market/traders";

const MARKETS = [
  { symbol: "STOX", name: "European Stocks Fund", start: 12_000, chance: 0.5 },
  { symbol: "BOND", name: "Government Bond Fund", start: 9_000, chance: 0.35 },
  { symbol: "GOLD", name: "Gold Fund", start: 16_000, chance: 0.4 },
  { symbol: "PROP", name: "Property Fund", start: 7_000, chance: 0.25 },
] as const;
const TICKS = 3000;
const LIMIT = 100;
const NOISE_PER_TICK = 0.0002;
const MOOD_PER_TICK = 0.00003;
const WINDOW = 30;
const PUSH = 1;
const PRICE_SCALE = 10_000;

function venueOf(symbol: string): Venue {
  return { exchange: "MAIN", symbol };
}

class Mood implements SimulatedTrader {
  readonly name = "mood";
  private lean = 0;
  private left = 0;

  constructor(
    private readonly random: SeededRandom,
    private readonly walk: RandomWalk,
  ) {}

  act(): void {
    if (this.left <= 0) {
      this.lean = this.random.normal() * MOOD_PER_TICK;
      this.left = this.random.integer(150, 300);
    }
    this.left -= 1;
    this.walk.value *= 1 + this.lean;
  }
}

class PensionFund implements SimulatedTrader {
  readonly name = "pension fund";
  private atLastReview: number[] = [];
  private pushes: number[] = [];

  constructor(
    private readonly random: SeededRandom,
    private readonly first: number,
    private readonly every: number,
    private readonly values: readonly RandomWalk[],
  ) {}

  act(desk: Desk): void {
    if (this.atLastReview.length === 0) this.remember();
    const since = desk.tick - this.first;
    if (since < 0) return;
    const age = since % this.every;
    if (age === 0) this.plan();
    if (age >= WINDOW) return;
    for (const [index, { symbol }] of MARKETS.entries()) {
      const push = this.pushes[index] ?? 0;
      const value = this.values[index];
      if (value) value.value *= 1 + push / WINDOW;
      const quantity = Math.min(
        60,
        Math.round(Math.abs(push) * 9_000 * this.random.between(0.6, 1.4)),
      );
      if (quantity > 0) desk.place(venueOf(symbol), push > 0 ? "buy" : "sell", null, quantity);
    }
    if (age === WINDOW - 1) this.remember();
  }

  private remember(): void {
    this.atLastReview = this.values.map(({ value }) => value);
  }

  private plan(): void {
    const returns = this.values.map(
      ({ value }, index) => value / (this.atLastReview[index] ?? value) - 1,
    );
    const average = returns.reduce((sum, value) => sum + value, 0) / returns.length;
    this.pushes = returns.map((value) => PUSH * (average - value));
  }
}

class Reference implements Strategy {
  private readonly keeper = new PositionKeeper();
  private readonly volumes: number[] = [];
  private readonly prices: number[][] = [];
  private readonly reviews: number[] = [];
  private chosen: readonly number[] | null = null;

  decide(view: MarketView): PlayerAction[] {
    const middles = MARKETS.map(({ symbol }) => middleFor(view, symbol));
    this.prices.push(middles.map((middle, index) => middle ?? this.lastPrice(index)));
    this.volumes.push(view.trades.reduce((sum, { quantity }) => sum + quantity, 0));
    this.findReview(view.tick);
    const next = this.nextReview();
    if (next === null) return [];
    const until = next - view.tick;
    const isActive = until <= 12 && until > -WINDOW;
    if (!isActive) this.chosen = null;
    else this.chosen ??= this.targets(this.lastReviewBefore(next) + WINDOW);
    return this.hold(view, this.chosen ?? [0, 0, 0, 0]);
  }

  private lastPrice(index: number): number {
    return this.prices.at(-1)?.[index] ?? 0;
  }

  private findReview(now: number): void {
    const recent = this.volumes.slice(-12);
    const usual = this.volumes.slice(-140, -20);
    const last = this.reviews.at(-1) ?? Number.NEGATIVE_INFINITY;
    if (usual.length < 60 || now - last < 100) return;
    const mean = (values: number[]) =>
      values.reduce((sum, value) => sum + value, 0) / values.length;
    if (mean(recent) > mean(usual) * 2.2) this.reviews.push(now - 8);
  }

  private nextReview(): number | null {
    const first = this.reviews[0];
    const last = this.reviews.at(-1);
    const steps = this.reviews.length - 1;
    if (first === undefined || last === undefined || steps < 1) return null;
    const every = (last - first) / steps;
    const starts = this.reviews.map((tick, index) => tick - index * every);
    const start = starts.reduce((sum, value) => sum + value, 0) / starts.length;
    const latest = Math.round(start + steps * every);
    return this.prices.length - 1 > latest + WINDOW ? Math.round(latest + every) : latest;
  }

  private lastReviewBefore(tick: number): number {
    return this.reviews.findLast((review) => review < tick) ?? 0;
  }

  private targets(since: number): number[] {
    const before = this.prices[since] ?? [];
    const now = this.prices.at(-1) ?? [];
    const returns = now.map((price, index) => price / (before[index] ?? price) - 1);
    const average = returns.reduce((sum, value) => sum + value, 0) / returns.length;
    return returns.map((value) => {
      const push = average - value;
      return Math.abs(push) < 0.0009 ? 0 : Math.sign(push) * LIMIT;
    });
  }

  private hold(view: MarketView, targets: readonly number[]): PlayerAction[] {
    return MARKETS.flatMap(({ symbol }, index) => {
      return this.keeper.move(view, venueOf(symbol), targets[index] ?? 0);
    });
  }
}

class FollowEveryTrend implements Strategy {
  private readonly prices: (number | null)[][] = [];

  decide(view: MarketView): PlayerAction[] {
    this.prices.push(MARKETS.map(({ symbol }) => middleFor(view, symbol)));
    if (view.tick < 250 || view.tick % 250 !== 0) return [];
    return MARKETS.flatMap(({ symbol }, index) => {
      const now = this.prices.at(-1)?.[index];
      const before = this.prices.at(-250)?.[index];
      if (!now || !before) return [];
      return moveTo(view, venueOf(symbol), Math.sign(now - before) * LIMIT);
    });
  }
}

const STARTER = `SYMBOLS = ["STOX", "BOND", "GOLD", "PROP"]


def middle(book):
    return (book.best_bid + book.best_ask) / 2


class Trader:
    def __init__(self):
        self.prices = {symbol: [] for symbol in SYMBOLS}

    def run(self, state):
        orders = []
        for symbol in SYMBOLS:
            prices = self.prices[symbol]
            prices.append(middle(state.books[symbol]))
            if state.tick < 250 or state.tick % 250 != 0:
                continue
            target = 100 if prices[-1] > prices[-250] else -100
            quantity = target - state.position[symbol]
            if quantity != 0:
                orders.append(Order(symbol, None, quantity))
        return orders
`;

export const level12: Level = {
  number: 12,
  title: "A Balanced Diet",
  topic: "Multiple markets at once",
  mode: "bot",
  briefing: [
    "Four funds trade side by side: European stocks (STOX), government bonds (BOND), gold (GOLD) and property (PROP). Their prices have no reason to move together, and usually they do not.",
    "Many large investors own all four. Most of the time you will not notice them.",
    "The starting bot follows the trend in each market, and it loses money. You can hold or be short up to 100 shares of each fund. Orders reach the market one tick later.",
  ],
  hints: [
    "Add up the traded quantity of all four markets for every tick. It is not the same all the time. When does it rise, and how long does it stay high?",
    "During those stretches, some prices rise and others fall. Compare this with what each of the four did since the previous stretch, and not only on its own but compared with the other three.",
  ],
  solution:
    "A large investor wants to keep an equal share in all four. At regular times, which you can work out after seeing two of them, it sells what has risen more than the average since last time and buys what has risen less. Take the same positions shortly before it starts, and close them when it is done after 30 ticks.",
  panels: ["chart"],
  ticks: TICKS,
  tickMillis: 0,
  opensAt: 9 * 3600,
  secondsPerTick: 9,
  candleTicks: 20,
  smallestReference: 15_000,
  goals: { oneStar: 0.3, twoStars: 0.5, threeStars: 0.75, maximumLoss: 100_000 },
  starterCode: STARTER,
  debrief: {
    mechanism: [
      "A pension fund wanted the same amount of money in each of the four markets. As prices moved, the winners became too large a part of its portfolio and the losers too small. At fixed intervals, it sold some of the winners and bought more of the losers.",
      "Its orders were large enough to move the prices for 30 ticks. A market that had done better than the average of the four was pushed down, and one that had done worse was pushed up, in proportion to the difference.",
      "The reference bot found the times in the traded volume, worked out the interval, and measured the four returns since the last review. It took the positions the fund was about to take and closed them when the fund was done.",
    ],
    realWorld: [
      "This is called rebalancing. Pension funds and mixed funds do it at the end of a month or a quarter, and banks publish estimates of how much they will buy and sell. Funds with leverage have to do it every day shortly before the close.",
      "The trade needs multiple markets at once, because no single price tells you what the investor will do. It also spreads the risk, since a surprise in one market is only a quarter of your position.",
    ],
    takeaway:
      "Think about who owns what. The rules that large investors set for themselves tell you what they will do next.",
  },
  createMarket(random) {
    const values = MARKETS.map(({ symbol, start }) => {
      const first = start + random.integer(-20, 20) * 25;
      return new RandomWalk(random.fork(symbol), first * NOISE_PER_TICK, first);
    });
    const every = random.integer(230, 290);
    const first = random.integer(80, 200);
    return {
      instruments: MARKETS.map(({ symbol, name }) => ({
        symbol,
        name,
        kind: "basket",
        positionLimit: LIMIT,
      })),
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0, makerFee: 0, delayTicks: 1 }],
      venues: MARKETS.map(({ symbol }) => venueOf(symbol)),
      startPrices: Object.fromEntries(
        MARKETS.map(({ symbol }, index) => [symbol, values[index]?.value ?? PRICE_SCALE]),
      ),
      traders: [
        ...values,
        ...values.map((walk, index) => new Mood(random.fork(`mood ${index}`), walk)),
        ...MARKETS.flatMap(({ symbol, chance }, index) => [
          new MarketMaker({
            name: `maker ${symbol}`,
            venue: venueOf(symbol),
            random: random.fork(`maker ${symbol}`),
            value: () => values[index]?.value ?? PRICE_SCALE,
            halfSpread: 3,
            levels: 4,
            step: 2,
            size: [60, 120],
            skewPerUnit: 0.0005,
            renewChance: 0.5,
          }),
          new NoiseTrader({
            name: `crowd ${symbol}`,
            venue: venueOf(symbol),
            random: random.fork(`crowd ${symbol}`),
            chance,
            size: [5, 40],
          }),
        ]),
        new PensionFund(random.fork("fund"), first, every, values),
      ],
      warmupTicks: 200,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new FollowEveryTrend(),
};
