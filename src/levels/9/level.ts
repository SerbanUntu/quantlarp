import type { Instrument, OptionContract, OptionRight, Venue } from "@/domain/instrument";
import { signOf } from "@/domain/order";
import type { Level } from "@/levels/level";
import { clamp, middleFor, moveTo, PositionKeeper } from "@/levels/orders";
import type { Desk, SimulatedTrader } from "@/market/market";
import type { MarketView, PlayerAction, Strategy } from "@/market/market-view";
import {
  DAYS_PER_YEAR,
  impliedVolatility,
  optionDelta,
  optionValue,
} from "@/market/option-pricing";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, NoiseTrader } from "@/market/traders";

const STOCK = "VELD";
const TICKS = 720;
const TICKS_PER_DAY = 144;
const FIRST_DAY = 11;
const EXPIRY = TICKS * 12;
const OPTION_LIMIT = 100;
const STOCK_LIMIT = 100;
const VOLATILITY = 0.16;
const TICKS_PER_YEAR = DAYS_PER_YEAR * TICKS_PER_DAY;
const RIGHTS: readonly OptionRight[] = ["call", "put"];

function venueOf(symbol: string): Venue {
  return { exchange: "MAIN", symbol };
}

const RISE_TICKS = 45;
const STAY_TICKS = 35;
const FALL_TICKS = 45;

interface Visit {
  readonly from: number;
  readonly symbol: string;
  readonly change: number;
}

function pressureOf({ from, change }: Visit, tick: number): number {
  const age = tick - from;
  if (age <= 0) return 0;
  const risen = Math.min(1, age / RISE_TICKS);
  const fallen = Math.min(1, Math.max(0, age - RISE_TICKS - STAY_TICKS) / FALL_TICKS);
  return change * risen * (1 - fallen);
}

class OptionMarket implements SimulatedTrader {
  readonly name = "option market";
  price: number;
  private general = 0;
  private now = 0;

  constructor(
    private readonly random: SeededRandom,
    private readonly start: number,
    private readonly visits: readonly Visit[],
  ) {
    this.price = start;
  }

  act(desk: Desk): void {
    this.now = desk.tick;
    this.price *= 1 + (this.random.normal() * VOLATILITY) / Math.sqrt(TICKS_PER_YEAR);
    this.general += this.random.normal() * 0.0012 - this.general * 0.004;
    for (const { from, symbol, change } of this.visits) {
      const age = desk.tick - from;
      if (age <= 0 || age > RISE_TICKS || !this.random.chance(0.6)) continue;
      desk.place(venueOf(symbol), change > 0 ? "buy" : "sell", null, this.random.integer(5, 20));
    }
  }

  valueOf(symbol: string, contract: OptionContract): number {
    const distance = contract.strike / this.start - 1;
    const smile = -0.45 * distance + 2.2 * distance ** 2;
    const pressure = this.visits
      .filter((visit) => visit.symbol === symbol)
      .reduce((sum, visit) => sum + pressureOf(visit, this.now), 0);
    const volatility = VOLATILITY + smile + this.general + pressure;
    const years = (EXPIRY - this.now) / TICKS_PER_YEAR;
    return optionValue(contract, this.price, volatility * Math.sqrt(years));
  }
}

function volatilitiesIn(view: MarketView): Map<string, number> {
  const price = middleFor(view, STOCK);
  const found = new Map<string, number>();
  if (price === null) return found;
  const years = (EXPIRY - view.tick) / TICKS_PER_YEAR;
  for (const { symbol, contract } of view.instruments) {
    const middle = middleFor(view, symbol);
    if (contract?.kind !== "option" || middle === null) continue;
    const volatility = impliedVolatility(contract, middle, price, years);
    if (volatility !== null) found.set(symbol, volatility);
  }
  return found;
}

function twinOf(symbol: string): string {
  return symbol.startsWith("C") ? symbol.replace("C", "P") : symbol.replace("P", "C");
}

class Reference implements Strategy {
  private readonly keeper = new PositionKeeper();
  private readonly gaps = new Map<string, number[]>();
  private held: { symbol: string; side: number } | null = null;

  decide(view: MarketView): PlayerAction[] {
    const volatilities = volatilitiesIn(view);
    const gapOf = (symbol: string) =>
      (volatilities.get(symbol) ?? 0) - (volatilities.get(twinOf(symbol)) ?? 0);
    if (this.held) {
      const { symbol, side } = this.held;
      const isBack = -side * gapOf(symbol) < 0.003;
      const actions = this.hold(view, symbol, isBack ? 0 : side);
      if (isBack && actions.length === 0) this.held = null;
      return actions;
    }
    for (const [symbol, volatility] of volatilities) {
      const gap = gapOf(symbol);
      if (!symbol.startsWith("C") || !volatilities.has(twinOf(symbol)) || volatility <= 0) continue;
      const earlier = this.gaps.get(symbol) ?? [];
      earlier.push(Math.abs(gap));
      this.gaps.set(symbol, earlier);
      const isGrowing = Math.abs(gap) > (earlier.at(-10) ?? 0) + 0.004;
      if (Math.abs(gap) < 0.045 || isGrowing) continue;
      this.held = { symbol, side: -Math.sign(gap) };
      return this.hold(view, symbol, this.held.side);
    }
    return [];
  }

  private hold(view: MarketView, call: string, side: number): PlayerAction[] {
    return [
      ...this.keeper.move(view, venueOf(call), side * OPTION_LIMIT),
      ...this.keeper.move(view, venueOf(twinOf(call)), -side * OPTION_LIMIT),
      ...this.keeper.move(view, venueOf(STOCK), -side * OPTION_LIMIT),
    ];
  }
}

class SellTheDearest implements Strategy {
  decide(view: MarketView): PlayerAction[] {
    if (view.tick !== 20) return [];
    const ranked = [...volatilitiesIn(view)].sort(([, a], [, b]) => a - b);
    const cheapest = ranked[0]?.[0];
    const dearest = ranked.at(-1)?.[0];
    const price = middleFor(view, STOCK) ?? 0;
    let exposure = 0;
    const orders = view.instruments.flatMap(({ symbol, contract }) => {
      if (contract?.kind !== "option") return [];
      const side = symbol === cheapest ? 1 : symbol === dearest ? -1 : 0;
      exposure += side * optionDelta(contract, price, 0.1) * OPTION_LIMIT;
      return moveTo(view, venueOf(symbol), side * OPTION_LIMIT);
    });
    const shares = clamp(Math.round(-exposure), -STOCK_LIMIT, STOCK_LIMIT);
    return [...orders, ...moveTo(view, venueOf(STOCK), shares)];
  }
}

function planVisits(random: SeededRandom, options: readonly Instrument[]): Visit[] {
  const strikes = [...new Set(options.map(({ contract }) => strikeOf(contract)))];
  const inner = options.filter(({ contract }) => {
    const place = strikes.indexOf(strikeOf(contract));
    return place > 0 && place < strikes.length - 1;
  });
  let from = random.integer(15, 28);
  return random
    .shuffle(inner)
    .slice(0, 5)
    .map(({ symbol }) => {
      const side = random.chance(0.5) ? "buy" : "sell";
      const visit = { from, symbol, change: signOf(side) * random.between(0.06, 0.08) };
      from += random.integer(130, 137);
      return visit;
    });
}

function strikeOf(contract: Instrument["contract"]): number {
  return contract?.kind === "option" ? contract.strike : 0;
}

export const level9: Level = {
  number: 9,
  title: "Calls and Puts",
  topic: "Options",
  mode: "manual",
  briefing: [
    "Veld Energy (VELD) has options that expire in 60 days. A call gains when the stock rises above its strike, and a put gains when the stock falls below it. The session covers the first 5 days.",
    "The table shows the price of each option and its volatility, which is the size of price swings that the option price stands for. It lets you compare options with different strikes. The delta tells how much an option gains when the stock rises by 1.00.",
    "You can hold or be short up to 100 of each option and up to 100 shares. Your exposure tells how many shares your whole position behaves like. An exposure near zero means that small moves of the stock do not matter to you.",
  ],
  hints: [
    "Options with low strikes always have a higher volatility here, and all volatilities rise and fall a little together. Neither of the two is an opportunity.",
    "Once in a while, a large investor buys or sells a lot of one single option. Compare the volatility of the call and the put with the same strike.",
  ],
  solution:
    "When one volatility moves 5 points or more away from the other option with the same strike, it comes back within a day. Buy the option if it became cheap, or sell it if it became expensive, and bring your exposure back to zero with the stock or with the other option.",
  panels: ["chart", "options", "book", "trades"],
  ticks: TICKS,
  tickMillis: 500,
  opensAt: (FIRST_DAY - 1) * 86_400,
  secondsPerTick: 86_400 / TICKS_PER_DAY,
  countsDays: true,
  candleTicks: 6,
  smallestReference: 20_000,
  goals: { oneStar: 0.25, twoStars: 0.5, threeStars: 0.75, maximumLoss: 40_000 },
  starterCode: null,
  debrief: {
    mechanism: [
      "Five times, a large investor bought or sold one single option for multiple hours. Its orders moved the price of that option, so its volatility went up or down by 6 to 8 points while all others stayed where they were. When the investor was done, the price slowly returned.",
      "A call and a put with the same strike must have the same volatility, because owning the call and being short the put is the same as owning the stock at that strike. So the other option showed what the fair volatility was.",
      "The higher volatility of low strikes was there all the time and never went away. Selling the most expensive option because of it earned nothing.",
    ],
    realWorld: [
      "Pension funds sell calls on stocks they own and buy puts as insurance, often at the same strikes and dates every month. Option market makers take the other side, remove the exposure to the stock, and wait for the price to return.",
      "The link between a call, a put and the stock is called put-call parity. The higher volatility of low strikes is called the skew. It exists because investors pay extra for protection against a crash.",
    ],
    takeaway:
      "Compare an option with what it should be worth given its neighbours, and hedge the stock, so that you only bet on what you understand.",
  },
  createMarket(random) {
    const middleStrike = 10_000 + random.integer(-4, 4) * 500;
    const start = middleStrike + random.integer(-100, 100);
    const options = [-2, -1, 0, 1, 2].flatMap((step) =>
      RIGHTS.map((right): Instrument => {
        const strike = middleStrike + step * 500;
        const symbol = `${right === "call" ? "C" : "P"}${strike / 100}`;
        return {
          symbol,
          name: `${strike / 100} ${right}`,
          kind: "option",
          positionLimit: OPTION_LIMIT,
          contract: { kind: "option", underlying: STOCK, right, strike },
          listing: { from: Number.NEGATIVE_INFINITY, until: EXPIRY },
        };
      }),
    );
    const visits = planVisits(random.fork("visits"), options);
    const market = new OptionMarket(random.fork("market"), start, visits);
    return {
      instruments: [
        { symbol: STOCK, name: "Veld Energy", kind: "stock", positionLimit: STOCK_LIMIT },
        ...options,
      ],
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0, makerFee: 0, delayTicks: 1 }],
      venues: [STOCK, ...options.map(({ symbol }) => symbol)].map(venueOf),
      startPrices: Object.fromEntries([
        [STOCK, start],
        ...options.map(({ symbol, contract }) => [
          symbol,
          contract?.kind === "option" ? Math.max(1, market.valueOf(symbol, contract)) : 1,
        ]),
      ]),
      traders: [
        market,
        new MarketMaker({
          name: "stock maker",
          venue: venueOf(STOCK),
          random: random.fork("stock maker"),
          value: () => market.price,
          halfSpread: 1.5,
          levels: 3,
          step: 2,
          size: [120, 240],
          skewPerUnit: 0.0005,
          renewChance: 0.4,
        }),
        ...options.flatMap(({ symbol, contract }) =>
          contract?.kind === "option"
            ? [
                new MarketMaker({
                  name: `maker ${symbol}`,
                  venue: venueOf(symbol),
                  random: random.fork(`maker ${symbol}`),
                  value: () => market.valueOf(symbol, contract),
                  halfSpread: 4,
                  levels: 3,
                  step: 2,
                  size: [60, 120],
                  skewPerUnit: 0.0005,
                  renewChance: 0.3,
                }),
              ]
            : [],
        ),
        ...[STOCK, ...options.map(({ symbol }) => symbol)].map(
          (symbol) =>
            new NoiseTrader({
              name: `crowd ${symbol}`,
              venue: venueOf(symbol),
              random: random.fork(`crowd ${symbol}`),
              chance: symbol === STOCK ? 0.5 : 0.08,
              size: [2, 15],
            }),
        ),
      ],
      warmupTicks: 144,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new SellTheDearest(),
};
