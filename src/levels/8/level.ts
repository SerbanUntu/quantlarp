import type { Venue } from "@/domain/instrument";
import { type Side, signOf } from "@/domain/order";
import type { Level } from "@/levels/level";
import { middleFor } from "@/levels/orders";
import type { Desk, SimulatedTrader } from "@/market/market";
import type { MarketView, PlayerAction, Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, RandomWalk } from "@/market/traders";

const SYMBOL = "SOLV";
const VENUE: Venue = { exchange: "MAIN", symbol: SYMBOL };
const TICKS = 3000;
const LIMIT = 100;
const BROKERS = ["Alder", "Birch", "Cedar", "Elm", "Hazel", "Maple"] as const;
const MOVE_TICKS = 12;
const TRADE_SIZE = [5, 40] as const;

class InformedBroker implements SimulatedTrader {
  private side: Side = "buy";
  private step = 0;
  private left = 0;
  private wait: number;

  constructor(
    readonly name: string,
    private readonly random: SeededRandom,
    private readonly walk: RandomWalk,
  ) {
    this.wait = random.integer(5, 30);
  }

  act(desk: Desk): void {
    if (this.left > 0) {
      this.walk.value += this.step;
      this.left -= 1;
      return;
    }
    this.wait -= 1;
    if (this.wait > 0) return;
    this.side = this.random.chance(0.5) ? "buy" : "sell";
    desk.place(VENUE, this.side, null, this.random.integer(...TRADE_SIZE));
    this.step = (signOf(this.side) * this.random.between(12, 20)) / MOVE_TICKS;
    this.left = MOVE_TICKS;
    this.wait = this.random.integer(4, 26);
  }
}

class UninformedBroker implements SimulatedTrader {
  constructor(
    readonly name: string,
    private readonly random: SeededRandom,
  ) {}

  act(desk: Desk): void {
    if (!this.random.chance(0.04)) return;
    const side = this.random.chance(0.5) ? "buy" : "sell";
    desk.place(VENUE, side, null, this.random.integer(...TRADE_SIZE));
  }
}

function quote(view: MarketView, fair: number, distance: number, size: number): PlayerAction[] {
  const held = view.positions[SYMBOL] ?? 0;
  const toBuy = Math.min(size, LIMIT - held);
  const toSell = Math.min(size, LIMIT + held);
  const order = { kind: "place", venue: VENUE } as const;
  const actions: PlayerAction[] = [{ kind: "cancel-all" }];
  if (toBuy > 0) {
    actions.push({ ...order, side: "buy", limit: Math.floor(fair - distance), quantity: toBuy });
  }
  if (toSell > 0) {
    actions.push({ ...order, side: "sell", limit: Math.ceil(fair + distance), quantity: toSell });
  }
  return actions;
}

interface Sighting {
  readonly tick: number;
  readonly broker: string;
  readonly sign: number;
  readonly price: number;
}

class Reference implements Strategy {
  private waiting: Sighting[] = [];
  private recent: Sighting[] = [];
  private readonly scores = new Map<string, { sum: number; count: number }>();

  decide(view: MarketView): PlayerAction[] {
    const middle = middleFor(view, SYMBOL);
    if (middle === null) return [];
    this.score(view.tick, middle);
    const seen = new Set<string>();
    for (const { taker, takerSide, tick } of view.trades) {
      if (taker === "player" || seen.has(taker)) continue;
      seen.add(taker);
      const sighting = { tick, broker: taker, sign: signOf(takerSide), price: middle };
      this.waiting.push(sighting);
      this.recent.push(sighting);
    }
    this.recent = this.recent.filter(({ tick }) => view.tick - tick < MOVE_TICKS);
    const expected = this.recent.reduce((sum, { broker, sign, tick }) => {
      const left = 1 - (view.tick - tick) / MOVE_TICKS;
      return sum + sign * this.trustedMove(broker) * left;
    }, 0);
    return quote(view, middle + expected, 3, 40);
  }

  private score(now: number, middle: number): void {
    const isDone = ({ tick }: Sighting) => now - tick >= MOVE_TICKS;
    for (const { broker, sign, price } of this.waiting.filter(isDone)) {
      const { sum, count } = this.scores.get(broker) ?? { sum: 0, count: 0 };
      this.scores.set(broker, { sum: sum + sign * (middle - price), count: count + 1 });
    }
    this.waiting = this.waiting.filter((sighting) => !isDone(sighting));
  }

  private trustedMove(broker: string): number {
    const { sum, count } = this.scores.get(broker) ?? { sum: 0, count: 0 };
    const average = count === 0 ? 0 : sum / count;
    return count >= 6 && average > 6 ? average : 0;
  }
}

class QuoteForEverybody implements Strategy {
  decide(view: MarketView): PlayerAction[] {
    const middle = middleFor(view, SYMBOL);
    return middle === null ? [] : quote(view, middle, 3, 30);
  }
}

const STARTER = `class Trader:
    def run(self, state):
        book = state.books["SOLV"]
        position = state.position["SOLV"]
        middle = (book.best_bid + book.best_ask) / 2

        buy_size = min(30, 100 - position)
        sell_size = min(30, 100 + position)

        return [
            Order("SOLV", round(middle - 0.03, 2), buy_size),
            Order("SOLV", round(middle + 0.03, 2), -sell_size),
        ]
`;

export const level8: Level = {
  number: 8,
  title: "Six Brokers",
  topic: "Trading against better informed traders",
  mode: "bot",
  briefing: [
    "Solvane Chemicals (SOLV) trades on an exchange that shows which broker sent the order behind each trade. Six brokers are active: Alder, Birch, Cedar, Elm, Hazel and Maple.",
    "The starting bot offers to buy and sell close to the middle, and never asks who is on the other side. Its trades look good at first, and most of the profit is gone a moment later.",
    "You can hold or be short up to 100 shares. Orders reach the market one tick later and are replaced on every tick. Every trade in state.trades has a broker. The name Dealer stands for the market maker, whose prices fill most of the book.",
  ],
  hints: [
    "For each trade, print what the price does in the next 10 or 20 ticks. Do this separately for buying and selling, and for each broker.",
    "Five of the brokers know no more than you do. After the trades of one of them, the price tends to keep moving in the same direction. It is a different broker on every market, so your bot has to find out by itself.",
  ],
  solution:
    "Keep a score for each broker: the average change of the price in the 12 ticks after its trades, counted as positive when it goes the way the broker traded. After a few trades, one score stands out. When that broker trades, move both of your prices by its score.",
  panels: ["chart"],
  ticks: TICKS,
  tickMillis: 0,
  opensAt: 9 * 3600,
  secondsPerTick: 9,
  showsBrokers: true,
  candleTicks: 20,
  smallestReference: 30_000,
  goals: { oneStar: 0.3, twoStars: 0.5, threeStars: 0.75, maximumLoss: 50_000 },
  starterCode: STARTER,
  debrief: {
    mechanism: [
      "One of the six brokers had a client who knew where the price was going. After each of its trades, the price moved by 0.12 to 0.20 in the same direction within 12 ticks. The other five traded at random.",
      "Offering good prices to everybody earned a little from the five and lost most of it to the sixth, who only traded when your price was about to be wrong.",
      "The reference bot measured what happened after the trades of each broker. Once one of them stood out, it moved its own prices as soon as that broker traded, and it bought or sold along with it.",
    ],
    realWorld: [
      "Losing to traders who know more is called adverse selection, and it is the main cost of making markets. The average price change after a trade is called its markout, and trading firms measure it for every client, exchange and strategy.",
      "Most exchanges hide who is trading, but some publish broker names. Elsewhere, firms sort orders by size, timing and the way they arrive, and give worse prices to the ones that tend to be right.",
    ],
    takeaway:
      "Every time you trade, ask why the other side wants to. Then measure whether it was right.",
  },
  createMarket(random) {
    const start = 5_000 + random.integer(-20, 20) * 25;
    const walk = new RandomWalk(random.fork("walk"), 1.2, start);
    const informed = random.pick(BROKERS);
    return {
      instruments: [
        { symbol: SYMBOL, name: "Solvane Chemicals", kind: "stock", positionLimit: LIMIT },
      ],
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0, makerFee: 0, delayTicks: 1 }],
      venues: [VENUE],
      startPrices: { [SYMBOL]: start },
      traders: [
        walk,
        new MarketMaker({
          name: "Dealer",
          venue: VENUE,
          random: random.fork("maker"),
          value: () => walk.value,
          halfSpread: 5,
          levels: 3,
          step: 2,
          size: [40, 90],
          skewPerUnit: 0.002,
          renewChance: 0.5,
        }),
        ...BROKERS.map((name) =>
          name === informed
            ? new InformedBroker(name, random.fork(name), walk)
            : new UninformedBroker(name, random.fork(name)),
        ),
      ],
      warmupTicks: 60,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new QuoteForEverybody(),
};
