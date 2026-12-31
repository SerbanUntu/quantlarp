import type { Venue } from "@/domain/instrument";
import { opposite, type Side, signOf } from "@/domain/order";
import type { Level } from "@/levels/level";
import { middleFor, moveTo } from "@/levels/orders";
import type { Desk, SimulatedTrader } from "@/market/market";
import type { MarketView, PlayerAction, Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, NoiseTrader, RandomWalk } from "@/market/traders";

const SYMBOL = "ORLA";
const TICKS = 720;
const LIMIT = 100;
const EXCHANGES = [
  { id: "NORTH", name: "Northgate", takerFee: 1, makerFee: 0, delayTicks: 1 },
  { id: "RIVER", name: "Riverside", takerFee: 0.5, makerFee: 0, delayTicks: 1 },
  { id: "CASTLE", name: "Castle Hill", takerFee: 1.5, makerFee: 0, delayTicks: 1 },
] as const;

type ExchangeId = (typeof EXCHANGES)[number]["id"];

function venueOn(exchange: string): Venue {
  return { exchange, symbol: SYMBOL };
}

interface Programme {
  readonly exchange: ExchangeId;
  readonly side: Side;
  readonly first: number;
  readonly every: number;
}

const REACH = 20;
const STAY_TICKS = 2;

class ClockworkOrder implements SimulatedTrader {
  readonly name: string;

  constructor(
    private readonly programme: Programme,
    private readonly random: SeededRandom,
    private readonly walk: RandomWalk,
  ) {
    this.name = `programme ${programme.exchange}`;
  }

  act(desk: Desk): void {
    const { exchange, side, first, every } = this.programme;
    const venue = venueOn(exchange);
    if (desk.tick < first) return;
    const age = (desk.tick - first) % every;
    if (age === STAY_TICKS) desk.cancelAll(venue);
    if (age !== 0) return;
    const reach = REACH + this.random.integer(-3, 3);
    const limit = Math.round(this.walk.value + signOf(side) * reach);
    desk.place(venue, side, limit, this.random.integer(750, 850));
  }
}

const MISSED_ROUNDS = 2;

interface Burst {
  readonly tick: number;
  readonly exchange: string;
  readonly side: Side;
}

class Reference implements Strategy {
  private readonly bursts: Burst[] = [];
  private flattenAt = Number.POSITIVE_INFINITY;

  decide(view: MarketView): PlayerAction[] {
    this.watch(view);
    if (view.tick >= this.flattenAt) {
      this.flattenAt = Number.POSITIVE_INFINITY;
      return [{ kind: "cancel-all" }, ...this.flatten(view)];
    }
    if (Number.isFinite(this.flattenAt)) return [];
    const next = this.predict(view.tick);
    if (!next || next.tick - view.tick > 11 || next.tick - view.tick < 1) return [];
    const middle = this.quietMiddle(view, next.exchange);
    if (middle === null) return [];
    this.flattenAt = next.tick + 3;
    const side = opposite(next.side);
    const limit = Math.round(middle + signOf(next.side) * 12);
    return [{ kind: "place", venue: venueOn(next.exchange), side, limit, quantity: LIMIT }];
  }

  private quietMiddle(view: MarketView, busy: string): number | null {
    const middles = EXCHANGES.filter(({ id }) => id !== busy).map(({ id }) =>
      middleFor(view, SYMBOL, id),
    );
    const known = middles.filter((middle) => middle !== null);
    return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
  }

  private watch(view: MarketView): void {
    for (const { venue, price, takerSide } of view.trades) {
      const middle = this.quietMiddle(view, venue.exchange);
      if (middle === null || Math.abs(price - middle) < 11) continue;
      const last = this.bursts.findLast(({ exchange }) => exchange === venue.exchange);
      if (last && view.tick - last.tick < 10) continue;
      this.bursts.push({ tick: view.tick, exchange: venue.exchange, side: takerSide });
    }
  }

  private predict(now: number): Burst | null {
    let soonest: Burst | null = null;
    for (const { id } of EXCHANGES) {
      const own = this.bursts.filter(({ exchange }) => exchange === id);
      const last = own.at(-1);
      if (!last || own.length < 2) continue;
      const steps = own.slice(1).map(({ tick }, index) => tick - (own[index]?.tick ?? 0));
      const every = Math.min(...steps);
      const rounds = Math.max(1, Math.ceil((now + 1 - last.tick) / every));
      if (rounds > MISSED_ROUNDS) continue;
      const tick = last.tick + rounds * every;
      if (!soonest || tick < soonest.tick) soonest = { ...last, tick };
    }
    return soonest;
  }

  private flatten(view: MarketView): PlayerAction[] {
    const held = view.positions[SYMBOL] ?? 0;
    if (held === 0) return [];
    const [best] = EXCHANGES.map(({ id, takerFee }) => {
      const book = view.books.find(({ venue }) => venue.exchange === id);
      const price = held > 0 ? (book?.bids[0]?.price ?? 0) : -(book?.asks[0]?.price ?? 1e9);
      return { id, worth: price - takerFee };
    }).sort((a, b) => b.worth - a.worth);
    return best ? moveTo(view, venueOn(best.id), 0) : [];
  }
}

const CHASE_TICKS = 5;

class ChaseTheGap implements Strategy {
  private readonly plans: { tick: number; actions: PlayerAction[] }[] = [];

  decide(view: MarketView): PlayerAction[] {
    if (this.plans.length === 0) {
      const middles = EXCHANGES.map(({ id }) => ({ id, middle: middleFor(view, SYMBOL, id) }));
      const known = middles.flatMap(({ id, middle }) => (middle === null ? [] : [{ id, middle }]));
      const [cheap, dear] = [
        known.reduce((a, b) => (b.middle < a.middle ? b : a)),
        known.reduce((a, b) => (b.middle > a.middle ? b : a)),
      ];
      if (dear.middle - cheap.middle >= 5) {
        const order = { kind: "place", limit: null, quantity: LIMIT } as const;
        const actions: PlayerAction[] = [
          { ...order, venue: venueOn(cheap.id), side: "buy" },
          { ...order, venue: venueOn(dear.id), side: "sell" },
        ];
        this.plans.push({ tick: view.tick + CHASE_TICKS, actions });
      }
    }
    if (this.plans[0]?.tick !== view.tick) return [];
    return this.plans.shift()?.actions ?? [];
  }
}

function planProgrammes(random: SeededRandom): Programme[] {
  const [buys, sells] = random.shuffle(EXCHANGES.map(({ id }) => id));
  const [short, long] = [random.integer(38, 44), random.integer(52, 60)];
  const [buyEvery, sellEvery] = random.chance(0.5) ? [short, long] : [long, short];
  return [
    {
      exchange: buys ?? "NORTH",
      side: "buy",
      first: random.integer(12, 30),
      every: buyEvery,
    },
    {
      exchange: sells ?? "RIVER",
      side: "sell",
      first: random.integer(32, 50),
      every: sellEvery,
    },
  ];
}

export const level5: Level = {
  number: 5,
  title: "Three Counters",
  topic: "One stock on multiple exchanges",
  mode: "manual",
  briefing: [
    "Orla Paper trades on three exchanges at once: Northgate, Riverside and Castle Hill. A share bought on one can be sold on another, so your position is counted over all three together.",
    "Most of the time the three prices are nearly equal. Now and then one of them is not, and the difference is gone before you can click.",
    "You can hold up to 100 shares, or be short up to 100 shares. An exchange charges a fee when your order trades at once. A limit order that waits in the book is free.",
  ],
  hints: [
    "Pick one exchange and look at its candles for a few minutes. Then do the same for the others. They do not all behave alike.",
    "Two exchanges have sudden jumps, one of them always up and the other always down. Write down the times at which they happen.",
  ],
  solution:
    "The jumps on one exchange always come after the same number of minutes. You cannot be fast enough to react, but a limit order that is already waiting there, about 0.12 away from the normal price, does not need to react.",
  panels: ["chart", "exchanges", "trades"],
  ticks: TICKS,
  tickMillis: 500,
  opensAt: 9 * 3600,
  secondsPerTick: 30,
  candleTicks: 4,
  smallestReference: 12_000,
  goals: { oneStar: 0.25, twoStars: 0.5, threeStars: 0.75, maximumLoss: 30_000 },
  starterCode: null,
  debrief: {
    mechanism: [
      "Two large investors were working through long orders with a simple program that sent one slice at fixed intervals. One of them always bought on the same exchange, and the other always sold on another one. The third exchange was quiet.",
      "Every slice was too large for the waiting orders, so it pushed the price on that one exchange away by about 0.20 for a second. Market makers then brought it back.",
      "The jumps were too short to chase. But they came like clockwork, so a limit order placed on the right exchange shortly before the next one was filled at a very good price. The position could then be closed at the normal price on a quiet exchange.",
    ],
    realWorld: [
      "Splitting a large order evenly over time is called a TWAP order, short for time-weighted average price. If the slices are too regular, other traders notice and position themselves ahead of them, so good programs vary the time and size of each slice.",
      "Stocks trade on many exchanges at once, and brokers use software that decides where to send each order. An order that looks at only one exchange often gets a worse price than it could have had.",
    ],
    takeaway:
      "If you cannot be the fastest, look for something you can predict, and be there before it happens.",
  },
  createMarket(random) {
    const start = 6_000 + random.integer(-20, 20) * 25;
    const walk = new RandomWalk(random.fork("walk"), 1.1, start);
    const programmes = planProgrammes(random.fork("programmes"));
    return {
      instruments: [{ symbol: SYMBOL, name: "Orla Paper", kind: "stock", positionLimit: LIMIT }],
      exchanges: EXCHANGES,
      venues: EXCHANGES.map(({ id }) => venueOn(id)),
      startPrices: { [SYMBOL]: start },
      traders: [
        walk,
        ...EXCHANGES.map(
          ({ id }) =>
            new MarketMaker({
              name: `maker ${id}`,
              venue: venueOn(id),
              random: random.fork(`maker ${id}`),
              value: () => walk.value,
              halfSpread: 2.5,
              levels: 5,
              step: 4,
              size: [25, 45],
              skewPerUnit: 0.002,
              renewChance: 0.35,
            }),
        ),
        ...EXCHANGES.map(
          ({ id }) =>
            new NoiseTrader({
              name: `crowd ${id}`,
              venue: venueOn(id),
              random: random.fork(`crowd ${id}`),
              chance: 0.4,
              size: [2, 16],
            }),
        ),
        ...programmes.map(
          (programme) =>
            new ClockworkOrder(programme, random.fork(`slices ${programme.exchange}`), walk),
        ),
      ],
      warmupTicks: 120,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new ChaseTheGap(),
};
