import type { Instrument, Venue } from "@/domain/instrument";
import type { Level } from "@/levels/level";
import { middleFor, moveTo, PositionKeeper } from "@/levels/orders";
import type { Desk, SimulatedTrader } from "@/market/market";
import type { MarketView, PlayerAction, Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, NoiseTrader, RandomWalk } from "@/market/traders";

const SPOT = "GRAIN";
const TICKS = 720;
const TICKS_PER_DAY = 10;
const FIRST_DAY = 31;
const LIMIT = 100;
const FIRST_EXPIRY = 130;
const EXPIRY_STEP = 180;
const CONTRACTS = 6;
const SHOWN_CONTRACTS = 3;

const WIDEN_FROM = 95;
const WIDEN_TICKS = 40;
const NARROW_FROM = 40;
const NARROW_TICKS = 30;

function venueOf(symbol: string): Venue {
  return { exchange: "MAIN", symbol };
}

function dayOf(tick: number): number {
  return FIRST_DAY + Math.floor(tick / TICKS_PER_DAY);
}

interface Roll {
  readonly shift: number;
  readonly size: number;
}

function squeezeAt(ticksLeft: number, { shift, size }: Roll): number {
  const since = WIDEN_FROM + shift - ticksLeft;
  if (since <= 0) return 0;
  const widened = Math.min(1, since / WIDEN_TICKS);
  const narrowed = Math.min(1, Math.max(0, NARROW_FROM - ticksLeft) / NARROW_TICKS);
  return size * widened * (1 - narrowed);
}

class RollingFund implements SimulatedTrader {
  readonly name = "commodity fund";

  constructor(
    private readonly random: SeededRandom,
    private readonly expiries: readonly number[],
    private readonly rolls: readonly Roll[],
    private readonly symbols: readonly string[],
  ) {}

  act(desk: Desk): void {
    for (const [index, expiry] of this.expiries.entries()) {
      const since = WIDEN_FROM + (this.rolls[index]?.shift ?? 0) - (expiry - desk.tick);
      const [near, next] = [this.symbols[index], this.symbols[index + 1]];
      if (since <= 0 || since > WIDEN_TICKS || !near || !next) continue;
      const quantity = this.random.integer(10, 25);
      if (desk.isOpen(venueOf(near))) desk.place(venueOf(near), "sell", null, quantity);
      if (desk.isOpen(venueOf(next))) desk.place(venueOf(next), "buy", null, quantity);
    }
  }
}

function futuresIn(view: MarketView): Instrument[] {
  return view.instruments
    .filter(({ kind }) => kind === "future")
    .sort((a, b) => (a.listing?.until ?? 0) - (b.listing?.until ?? 0));
}

class Reference implements Strategy {
  private readonly keeper = new PositionKeeper();

  decide(view: MarketView): PlayerAction[] {
    const [near, next, last] = futuresIn(view);
    if (!near?.listing || !next) return [];
    const left = near.listing.until - view.tick;
    const target = left > 90 || left <= 9 ? 0 : left > 52 ? LIMIT : left > 44 ? 0 : -LIMIT;
    return [
      ...this.keeper.move(view, venueOf(near.symbol), -target),
      ...this.keeper.move(view, venueOf(next.symbol), target),
      ...(last ? this.keeper.move(view, venueOf(last.symbol), 0) : []),
    ];
  }
}

class FollowTheTrend implements Strategy {
  private readonly seen: number[] = [];

  decide(view: MarketView): PlayerAction[] {
    const spot = middleFor(view, SPOT);
    const [near] = futuresIn(view);
    if (spot === null || !near) return [];
    this.seen.push(spot);
    const before = this.seen.at(-40);
    if (before === undefined || view.tick % 40 !== 0) return [];
    const side = Math.sign(spot - before);
    return moveTo(view, venueOf(near.symbol), side * LIMIT);
  }
}

export const level7: Level = {
  number: 7,
  title: "Grain in Store",
  topic: "Commodity futures",
  mode: "manual",
  briefing: [
    "A future is an agreement on a price today for grain on a later day. You can trade grain itself (GRAIN) and three futures on it. The session covers 72 days, and a new future is listed whenever one expires.",
    "On its last day, a future is settled in cash at the price of grain. Until then, it can cost more or less than grain, because storing grain costs money and because other traders have reasons of their own.",
    "You can hold or be short up to 100 units of grain and of each future. The first future expires early, so use it to look around.",
  ],
  hints: [
    "The price of grain itself goes up and down without a pattern. Look at the futures table instead, at how far each future is above or below grain and at how that changes.",
    "Watch the two futures that expire first during the 10 days before the first one expires. Their distance does something it does not do at other times, and then undoes it.",
  ],
  solution:
    "A large fund never wants to receive grain, so about 9 days before a future expires it starts selling it and buying the one after it. This takes 4 days. In the last 4 days, the distance returns to normal. Buying one future and selling the other at the same time removes the risk of the grain price.",
  panels: ["chart", "futures", "book", "trades"],
  ticks: TICKS,
  tickMillis: 500,
  opensAt: (FIRST_DAY - 1) * 86_400,
  secondsPerTick: 86_400 / TICKS_PER_DAY,
  countsDays: true,
  candleTicks: 5,
  smallestReference: 25_000,
  goals: { oneStar: 0.25, twoStars: 0.5, threeStars: 0.75, maximumLoss: 50_000 },
  starterCode: null,
  debrief: {
    mechanism: [
      "A commodity fund wanted to stay invested in grain without ever receiving any. Before each expiry, it had to sell the future that was about to expire and buy the next one. This is called rolling.",
      "It started about 9 days before the expiry and took 4 days. Its orders pushed the first future down and the second one up, so the distance between them grew. When it was done, the distance shrank again, because the expiring future had to end at the price of grain.",
      "Selling the first future and buying the second just before the roll earned the first move. Turning the position around afterwards earned the second. Holding both sides at once removed the risk of the grain price itself.",
    ],
    realWorld: [
      "Funds that follow a commodity index hold billions in futures and roll them on published dates. For years, traders positioned themselves ahead of the best known of these, the Goldman roll, which cost the funds a noticeable part of their return.",
      "Buying one expiry and selling another is a calendar spread. It is one of the most common trades in commodity markets, since it depends on storage and timing instead of on the price of the commodity.",
    ],
    takeaway:
      "Look for traders who have to trade on a certain date whatever the price is, and be the one who trades with them.",
  },
  createMarket(random) {
    const start = 8_000 + random.integer(-20, 20) * 25;
    const spot = new RandomWalk(random.fork("spot"), 7, start);
    const storagePerDay = random.between(1.5, 4);
    const expiries = Array.from(
      { length: CONTRACTS },
      (_, index) => FIRST_EXPIRY + index * EXPIRY_STEP,
    );
    const rollRandom = random.fork("rolls");
    const rolls = expiries.map(() => ({
      shift: rollRandom.integer(-4, 4),
      size: rollRandom.between(70, 110),
    }));
    const futures = expiries.map((until, index): Instrument => {
      const day = dayOf(until);
      return {
        symbol: `GRAIN-${day}`,
        name: `Grain future for Day ${day}`,
        kind: "future",
        positionLimit: LIMIT,
        contract: { kind: "future", underlying: SPOT },
        listing: { from: FIRST_EXPIRY + (index - SHOWN_CONTRACTS) * EXPIRY_STEP, until },
      };
    });
    let now = Number.NEGATIVE_INFINITY;
    const clock: SimulatedTrader = {
      name: "clock",
      act: ({ tick }) => {
        now = tick;
      },
    };
    const futureValue = (index: number, tick: number) => {
      const left = (expiries[index] ?? 0) - tick;
      const own = rolls[index];
      const earlier = rolls[index - 1];
      const pushedDown = own ? squeezeAt(left, own) / 2 : 0;
      const pushedUp = earlier ? squeezeAt(left - EXPIRY_STEP, earlier) / 2 : 0;
      return spot.value + (storagePerDay * left) / TICKS_PER_DAY - pushedDown + pushedUp;
    };
    return {
      instruments: [
        { symbol: SPOT, name: "Grain", kind: "commodity", positionLimit: LIMIT },
        ...futures,
      ],
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0, makerFee: 0, delayTicks: 1 }],
      venues: [venueOf(SPOT), ...futures.map(({ symbol }) => venueOf(symbol))],
      startPrices: Object.fromEntries([
        [SPOT, start],
        ...futures.map(({ symbol, listing }, index) => [
          symbol,
          Math.round(futureValue(index, Math.max(0, listing?.from ?? 0))),
        ]),
      ]),
      traders: [
        clock,
        spot,
        new MarketMaker({
          name: "grain maker",
          venue: venueOf(SPOT),
          random: random.fork("grain maker"),
          value: () => spot.value,
          halfSpread: 3,
          levels: 3,
          step: 2,
          size: [60, 120],
          skewPerUnit: 0.001,
          renewChance: 0.4,
        }),
        ...futures.map(
          ({ symbol }, index) =>
            new MarketMaker({
              name: `maker ${symbol}`,
              venue: venueOf(symbol),
              random: random.fork(`maker ${symbol}`),
              value: () => futureValue(index, now),
              halfSpread: 3,
              levels: 4,
              step: 2,
              size: [80, 160],
              skewPerUnit: 0.0005,
              renewChance: 0.4,
            }),
        ),
        new RollingFund(
          random.fork("fund"),
          expiries,
          rolls,
          futures.map(({ symbol }) => symbol),
        ),
        ...[SPOT, ...futures.map(({ symbol }) => symbol)].map(
          (symbol) =>
            new NoiseTrader({
              name: `crowd ${symbol}`,
              venue: venueOf(symbol),
              random: random.fork(`crowd ${symbol}`),
              chance: 0.35,
              size: [2, 20],
            }),
        ),
      ],
      warmupTicks: 100,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new FollowTheTrend(),
};
