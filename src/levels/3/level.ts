import type { Venue } from "@/domain/instrument";
import { opposite, type Side, signOf } from "@/domain/order";
import type { Level } from "@/levels/level";
import type { Desk, SimulatedTrader } from "@/market/market";
import type { BookView, MarketView, PlayerAction, Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, NoiseTrader } from "@/market/traders";

const SYMBOL = "NRDC";
const VENUE: Venue = { exchange: "MAIN", symbol: SYMBOL };
const TICKS = 720;
const LIMIT = 100;
const SHOWN = 60;

interface Value {
  current: number;
}

class Drift implements SimulatedTrader {
  readonly name = "drift";

  constructor(
    private readonly random: SeededRandom,
    private readonly value: Value,
  ) {}

  act(): void {
    this.value.current += this.random.normal() * 1.3;
  }
}

interface Visit {
  readonly from: number;
  readonly side: Side;
  readonly isReal: boolean;
  readonly total: number;
}

const WORK_TICKS = 70;
const AFTER_CENTS = 130;

class Visitor implements SimulatedTrader {
  readonly name: string;
  private price: number | null = null;
  private left: number;
  private finishedAt: number | null = null;

  constructor(
    index: number,
    private readonly visit: Visit,
    private readonly random: SeededRandom,
    private readonly value: Value,
  ) {
    this.name = `visitor-${index}`;
    this.left = visit.total;
  }

  act(desk: Desk): void {
    const age = desk.tick - this.visit.from;
    if (age < 0) return;
    if (this.visit.isReal) this.work(desk, age);
    else this.pretend(desk, age);
  }

  private work(desk: Desk, age: number): void {
    const { side, total } = this.visit;
    if (this.finishedAt !== null) {
      const since = desk.tick - this.finishedAt;
      if (since <= 40) this.value.current += (signOf(side) * AFTER_CENTS) / 40;
      return;
    }
    const held = Math.abs(desk.position(SYMBOL));
    this.left = total - held;
    if (this.left <= 0 || age > WORK_TICKS) {
      desk.cancelAll(VENUE);
      this.finishedAt = desk.tick;
      return;
    }
    this.price ??= this.nearPrice(desk, 1);
    this.value.current = this.keepNear(this.price);
    const waiting = desk
      .book(VENUE)
      .ordersOf(this.name)
      .reduce((sum, order) => sum + order.remaining, 0);
    if (waiting < SHOWN / 2) {
      desk.cancelAll(VENUE);
      desk.place(VENUE, side, this.price, Math.min(SHOWN, this.left));
    }
  }

  private pretend(desk: Desk, age: number): void {
    const { side } = this.visit;
    desk.cancelAll(VENUE);
    if (age > WORK_TICKS) return;
    const best = desk.book(VENUE).best(side);
    const other = desk.book(VENUE).best(opposite(side));
    if (best === null || other === null) return;
    const distance = this.random.integer(5, 7);
    desk.place(VENUE, side, best - signOf(side) * distance, this.random.integer(380, 460));
  }

  private nearPrice(desk: Desk, distance: number): number {
    return Math.round(desk.middle(VENUE) - signOf(this.visit.side) * distance);
  }

  private keepNear(price: number): number {
    const wanted = price + signOf(this.visit.side) * 2;
    return this.value.current + (wanted - this.value.current) * 0.3;
  }
}

class Pressure implements SimulatedTrader {
  readonly name = "pressure";

  constructor(
    private readonly visits: readonly Visit[],
    private readonly random: SeededRandom,
  ) {}

  act(desk: Desk): void {
    const visit = this.visits.find(
      ({ from, isReal }) => isReal && desk.tick > from + 2 && desk.tick < from + WORK_TICKS,
    );
    if (!visit || !this.random.chance(0.6)) return;
    desk.place(VENUE, opposite(visit.side), null, this.random.integer(10, 34));
  }
}

function planVisits(random: SeededRandom): Visit[] {
  const kinds = random.shuffle([true, true, true, false, false]);
  let from = random.integer(15, 30);
  return kinds.map((isReal) => {
    const visit: Visit = {
      from,
      side: random.chance(0.5) ? "buy" : "sell",
      isReal,
      total: random.integer(650, 800),
    };
    from += random.integer(130, 142);
    return visit;
  });
}

function goTo(view: MarketView, target: number): PlayerAction[] {
  const change = target - (view.positions[SYMBOL] ?? 0);
  if (change === 0) return [];
  const side = change > 0 ? "buy" : "sell";
  return [{ kind: "place", venue: VENUE, side, limit: null, quantity: Math.abs(change) }];
}

const WINDOW = 24;

class Reference implements Strategy {
  private readonly hits: { tick: number; price: number; side: Side; quantity: number }[] = [];
  private closeAt = Number.POSITIVE_INFINITY;

  decide(view: MarketView): PlayerAction[] {
    for (const { tick, price, takerSide, quantity } of view.trades) {
      this.hits.push({ tick, price, side: opposite(takerSide), quantity });
    }
    if (view.tick >= this.closeAt) {
      this.closeAt = Number.POSITIVE_INFINITY;
      return goTo(view, 0);
    }
    if (Number.isFinite(this.closeAt)) return [];
    const side = this.findAbsorber(view);
    if (side === null) return [];
    this.closeAt = view.tick + WORK_TICKS + 20;
    return goTo(view, signOf(side) * LIMIT);
  }

  private findAbsorber(view: MarketView): Side | null {
    const book = view.books[0];
    if (!book) return null;
    const traded = new Map<string, { side: Side; price: number; quantity: number }>();
    for (const hit of this.hits) {
      if (hit.tick <= view.tick - WINDOW) continue;
      const key = `${hit.side}${hit.price}`;
      const entry = traded.get(key) ?? { side: hit.side, price: hit.price, quantity: 0 };
      entry.quantity += hit.quantity;
      traded.set(key, entry);
    }
    for (const { side, price, quantity } of traded.values()) {
      if (quantity >= SHOWN * 2.8 && isStillBest(book, side, price)) return side;
    }
    return null;
  }
}

function isStillBest(book: BookView, side: Side, price: number): boolean {
  return (side === "buy" ? book.bids : book.asks)[0]?.price === price;
}

class FollowTheBiggest implements Strategy {
  private closeAt = Number.POSITIVE_INFINITY;

  decide(view: MarketView): PlayerAction[] {
    const book = view.books[0];
    if (!book) return [];
    if (view.tick >= this.closeAt) {
      this.closeAt = Number.POSITIVE_INFINITY;
      return goTo(view, 0);
    }
    if (Number.isFinite(this.closeAt)) return [];
    const total = (levels: BookView["bids"]) =>
      levels.reduce((sum, { quantity }) => sum + quantity, 0);
    const bids = total(book.bids);
    const asks = total(book.asks);
    if (Math.max(bids, asks) < 2 * Math.min(bids, asks)) return [];
    this.closeAt = view.tick + 90;
    return goTo(view, (bids > asks ? 1 : -1) * LIMIT);
  }
}

export const level3: Level = {
  number: 3,
  title: "Footprints",
  topic: "Reading an order book",
  mode: "manual",
  briefing: [
    "There is no news today. All you have is the order book of Nordic Cement and the list of recent trades.",
    "Large investors visit this market during the session. They do not announce themselves, but they cannot trade without leaving traces.",
    "You can hold up to 100 shares, or be short up to 100 shares. Whatever you still hold at the end is valued at the middle price.",
  ],
  hints: [
    "An order in the book is only a promise, and it can be withdrawn. A trade is a fact.",
    "An investor can show a small part of an order and hide the rest. When many trades hit the best price, compare how much was on offer there with how much actually traded.",
    "When far more trades at one price than was ever shown there, a large investor is refilling a hidden order. It holds the price in place, and once it is filled, the price moves in the direction that investor was trading. A huge order that keeps its distance and never trades tells you nothing.",
  ],
  panels: ["chart", "book", "trades"],
  ticks: TICKS,
  tickMillis: 500,
  opensAt: 9 * 3600,
  secondsPerTick: 30,
  candleTicks: 6,
  smallestReference: 20_000,
  goals: { oneStar: 0.25, twoStars: 0.5, threeStars: 0.75, maximumLoss: 30_000 },
  starterCode: null,
  debrief: {
    mechanism: [
      "Three times, a large investor worked an order of around 700 shares while showing at most 60 of them. Every time the visible part was used up, it was refilled at the same price. The clue was that far more traded at that price than was ever displayed there.",
      "While the hidden order was active, it held the price in place. Once it was done, the sellers or buyers it had been absorbing were gone and the price moved in its direction.",
      "Twice, somebody showed a very large order a few cents away from the best price. It moved whenever the market came closer and never traded. It said nothing about where the price was going.",
    ],
    realWorld: [
      "Orders that show only a small part of their size are called iceberg orders, and most exchanges support them. Trading firms look for them by comparing traded volume with displayed volume.",
      "Showing orders that you never intend to fill is called spoofing. It is illegal, and traders have gone to prison for it.",
    ],
    takeaway: "Trust what traded more than what is displayed, since only one of them costs money.",
  },
  createMarket(random) {
    const start = 7_500 + random.integer(-20, 20) * 25;
    const value: Value = { current: start };
    const visits = planVisits(random.fork("visits"));
    return {
      instruments: [{ symbol: SYMBOL, name: "Nordic Cement", kind: "stock", positionLimit: LIMIT }],
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0, makerFee: 0, delayTicks: 1 }],
      venues: [VENUE],
      startPrices: { [SYMBOL]: start },
      traders: [
        new Drift(random.fork("drift"), value),
        new MarketMaker({
          name: "maker",
          venue: VENUE,
          random: random.fork("maker"),
          value: () => value.current,
          halfSpread: 3,
          levels: 8,
          step: 1,
          size: [6, 18],
          skewPerUnit: 0.004,
          renewChance: 0.2,
        }),
        ...visits.map(
          (visit, index) => new Visitor(index, visit, random.fork(`visitor-${index}`), value),
        ),
        new Pressure(visits, random.fork("pressure")),
        new NoiseTrader({
          name: "crowd",
          venue: VENUE,
          random: random.fork("crowd"),
          chance: 0.5,
          size: [2, 20],
        }),
      ],
      warmupTicks: 120,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new FollowTheBiggest(),
};
