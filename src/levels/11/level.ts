import type { Instrument, OptionContract, OptionRight, Venue } from "@/domain/instrument";
import type { Level } from "@/levels/level";
import { clamp, middleFor, PositionKeeper } from "@/levels/orders";
import type { Desk, SimulatedTrader } from "@/market/market";
import type { MarketView, PlayerAction, Strategy } from "@/market/market-view";
import { DAYS_PER_YEAR, optionDelta, optionValue } from "@/market/option-pricing";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, NoiseTrader } from "@/market/traders";

const STOCK = "THEA";
const WEEK_TICKS = 100;
const WEEKS = 8;
const TICKS = WEEK_TICKS * WEEKS;
const TICKS_PER_DAY = 20;
const DAYS_PER_WEEK = WEEK_TICKS / TICKS_PER_DAY;
const FIRST_DAY = 11;
const EVENT_TICK = 60;
const ANNOUNCE_TICK = 3;
const LIMIT = 50;
const VOLATILITY = 0.14;
const TICKS_PER_YEAR = DAYS_PER_YEAR * TICKS_PER_DAY;
const AGENDA = "Agenda";
const NEWSROOM = "Continental Wire";

type EventKind = "results" | "ruling";

const COMING: Record<EventKind, string> = {
  results: "Thea Pharma publishes its sales figures",
  ruling: "The medicines agency decides on a Thea Pharma drug",
};

const OUTCOMES: Record<EventKind, Record<1 | -1, string>> = {
  results: {
    1: "Thea Pharma sales are better than expected",
    [-1]: "Thea Pharma sales are worse than expected",
  },
  ruling: {
    1: "The medicines agency approves the Thea Pharma drug",
    [-1]: "The medicines agency rejects the Thea Pharma drug",
  },
};

const FILLER = [
  "Thea Pharma opens a new office in Lisbon",
  "Analysts disagree about the outlook for drug makers",
  "Thea Pharma names a new head of design",
  "Health ministers meet for their yearly conference",
  "Hospital orders little changed this month",
];

interface Week {
  readonly start: number;
  readonly kind: EventKind;
  readonly side: 1 | -1;
  readonly impliedMove: number;
  readonly filler: string | null;
}

interface Plan {
  readonly weeks: readonly Week[];
  readonly prices: readonly number[];
}

function venueOf(symbol: string): Venue {
  return { exchange: "MAIN", symbol };
}

function planSession(random: SeededRandom): Plan {
  const kinds = [
    ...random.shuffle(["results", "ruling"] as const),
    ...random.shuffle(["results", "results", "results", "ruling", "ruling", "ruling"] as const),
  ];
  const filler = random.shuffle(FILLER);
  const prices: number[] = [];
  const weeks: Week[] = [];
  let price = 10_000 + random.integer(-20, 20) * 50;
  for (const [index, kind] of kinds.entries()) {
    const side = random.chance(0.5) ? 1 : -1;
    const start = index * WEEK_TICKS;
    const isFillerWeek = random.chance(0.5);
    weeks.push({
      start,
      kind,
      side,
      impliedMove: random.between(0.046, 0.054),
      filler: isFillerWeek ? (filler.pop() ?? null) : null,
    });
    const move = kind === "results" ? random.between(0.008, 0.02) : random.between(0.064, 0.08);
    for (let tick = 0; tick < WEEK_TICKS; tick++) {
      price *= 1 + (random.normal() * VOLATILITY) / Math.sqrt(TICKS_PER_YEAR);
      if (tick === EVENT_TICK) price *= 1 + side * move;
      prices.push(price);
    }
  }
  return { weeks, prices };
}

class EventMarket implements SimulatedTrader {
  readonly name = "event market";
  price: number;
  private now = 0;

  constructor(private readonly plan: Plan) {
    this.price = plan.prices[0] ?? 0;
  }

  act(desk: Desk): void {
    this.now = desk.tick;
    this.price = this.plan.prices[Math.max(0, desk.tick)] ?? this.price;
    for (const { start, kind, side, filler } of this.plan.weeks) {
      const eventTick = start + EVENT_TICK;
      const day = FIRST_DAY + Math.floor(eventTick / TICKS_PER_DAY);
      if (desk.tick === start + ANNOUNCE_TICK) desk.publish(`Day ${day}: ${COMING[kind]}`, AGENDA);
      if (desk.tick === eventTick) desk.publish(OUTCOMES[kind][side], NEWSROOM);
      if (filler && desk.tick === start + 30) desk.publish(filler, NEWSROOM);
    }
  }

  valueOf(contract: OptionContract, week: Week): number {
    return optionValue(contract, this.price, deviationAt(this.now, week));
  }
}

function deviationAt(tick: number, { start, impliedMove }: Week): number {
  const age = tick - start;
  const usual = (VOLATILITY ** 2 * Math.max(0, WEEK_TICKS - age)) / TICKS_PER_YEAR;
  return Math.sqrt(usual + (age < EVENT_TICK ? impliedMove ** 2 : 0));
}

function listOptions({ weeks, prices }: Plan): { instrument: Instrument; week: Week }[] {
  const rights: readonly OptionRight[] = ["call", "put"];
  return weeks.flatMap((week, index) => {
    const middle = Math.round((prices[week.start] ?? 0) / 100);
    const day = FIRST_DAY + (index + 1) * DAYS_PER_WEEK;
    return [-4, 0, 4].flatMap((step) =>
      rights.map((right) => {
        const strike = (middle + step) * 100;
        const instrument: Instrument = {
          symbol: `${right === "call" ? "C" : "P"}${middle + step}-${day}`,
          name: `${middle + step} ${right} for Day ${day}`,
          kind: "option",
          positionLimit: LIMIT,
          contract: { kind: "option", underlying: STOCK, right, strike },
          listing: { from: week.start, until: week.start + WEEK_TICKS },
        };
        return { instrument, week };
      }),
    );
  });
}

function middlePair(view: MarketView): Instrument[] {
  const strikes = view.instruments.flatMap(({ contract }) =>
    contract?.kind === "option" ? [contract.strike] : [],
  );
  const middle = [...new Set(strikes)].sort((a, b) => a - b)[1];
  return view.instruments.filter(
    ({ contract }) => contract?.kind === "option" && contract.strike === middle,
  );
}

function straddle(
  keeper: PositionKeeper,
  view: MarketView,
  side: number,
  deviation: number | null,
): PlayerAction[] {
  const price = middleFor(view, STOCK) ?? 0;
  const pair = middlePair(view);
  let exposure = 0;
  const orders = pair.flatMap(({ symbol, contract }) => {
    if (contract?.kind === "option" && deviation !== null) {
      exposure += side * LIMIT * optionDelta(contract, price, deviation);
    }
    return keeper.move(view, venueOf(symbol), side * LIMIT);
  });
  const shares = clamp(Math.round(-exposure), -LIMIT, LIMIT);
  return [...orders, ...keeper.move(view, venueOf(STOCK), shares)];
}

class Reference implements Strategy {
  private readonly keeper = new PositionKeeper();
  private side = 0;

  decide(view: MarketView): PlayerAction[] {
    for (const { headline } of view.news) {
      if (headline.endsWith(COMING.results)) this.side = -1;
      if (headline.endsWith(COMING.ruling)) this.side = 1;
    }
    const age = view.tick % WEEK_TICKS;
    if (age === 45) return straddle(this.keeper, view, this.side, 0.05);
    if (age >= EVENT_TICK + 3) return straddle(this.keeper, view, 0, null);
    return [];
  }
}

class AlwaysSell implements Strategy {
  private readonly keeper = new PositionKeeper();

  decide(view: MarketView): PlayerAction[] {
    const age = view.tick % WEEK_TICKS;
    if (age === 45) return straddle(this.keeper, view, -1, 0.05);
    if (age >= EVENT_TICK + 6) return straddle(this.keeper, view, 0, null);
    return [];
  }
}

export const level11: Level = {
  number: 11,
  title: "Decision Days",
  topic: "Options and their underlying stock around events",
  mode: "manual",
  briefing: [
    "Every week there is one important day for Thea Pharma (THEA). The agenda in the news feed tells you which day it is and what happens on it, but not how it ends.",
    "Every week has its own options, which are listed on its first day and settled in cash 5 days later. The table shows their volatility, which is high before an event because everybody knows that something will happen.",
    "You can hold or be short up to 50 of each option and 50 shares. Your exposure tells how many shares your whole position behaves like. The session covers 8 weeks.",
  ],
  hints: [
    "Nobody can tell you whether an event ends well or badly. Buying or selling a call and a put with the same strike together is a bet on how far the stock moves, in either direction.",
    "Before an event, add the prices of the call and the put in the middle. This is the move that the market expects. Compare it with how far the stock really moves, for each of the two kinds of event.",
  ],
  solution:
    "The market expects about the same move every week, but sales figures move the stock much less than that and decisions of the medicines agency move it much more. Take your position in the middle call and put a day before the event, and close it right after.",
  panels: ["chart", "options", "book", "news"],
  ticks: TICKS,
  tickMillis: 500,
  opensAt: (FIRST_DAY - 1) * 86_400,
  secondsPerTick: 86_400 / TICKS_PER_DAY,
  countsDays: true,
  candleTicks: 5,
  smallestReference: 40_000,
  goals: { oneStar: 0.25, twoStars: 0.5, threeStars: 0.75, maximumLoss: 50_000 },
  starterCode: null,
  debrief: {
    mechanism: [
      "Before every event, the options stood for a move of about 5%, whatever kind of event it was. Sales figures moved the stock by only 1% to 2%, and decisions of the medicines agency by 6% to 8%.",
      "So the options were too expensive before sales figures and too cheap before decisions. Selling the middle call and put before the first kind and buying them before the second kind earned money, whichever way the stock went.",
      "Right after each event, the volatility dropped, because there was nothing left to wait for. This helped everybody who had sold options, and it hurt everybody who had bought them for an event that turned out to be small.",
    ],
    realWorld: [
      "The drop in volatility after an event is called a volatility crush. Many beginners buy options before company results, are right about the direction, and still lose money because of it.",
      "Trading desks compare the move that options stand for with the moves after similar events in the past. Regular results tend to be priced a little too high, because many investors buy protection. Events with only two very different outcomes are harder to price.",
    ],
    takeaway:
      "An option is not cheap or expensive by itself. It is cheap or expensive compared with the move that really comes.",
  },
  createMarket(random) {
    const plan = planSession(random.fork("plan"));
    const market = new EventMarket(plan);
    const options = listOptions(plan);
    return {
      instruments: [
        { symbol: STOCK, name: "Thea Pharma", kind: "stock", positionLimit: LIMIT },
        ...options.map(({ instrument }) => instrument),
      ],
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0, makerFee: 0, delayTicks: 1 }],
      venues: [STOCK, ...options.map(({ instrument }) => instrument.symbol)].map(venueOf),
      startPrices: Object.fromEntries([
        [STOCK, Math.round(market.price)],
        ...options.map(({ instrument }) => [instrument.symbol, 100]),
      ]),
      traders: [
        market,
        new MarketMaker({
          name: "stock maker",
          venue: venueOf(STOCK),
          random: random.fork("stock maker"),
          value: () => market.price,
          halfSpread: 2,
          levels: 3,
          step: 2,
          size: [60, 120],
          skewPerUnit: 0.0005,
          renewChance: 0.4,
        }),
        ...options.flatMap(({ instrument: { symbol, contract }, week }) =>
          contract?.kind === "option"
            ? [
                new MarketMaker({
                  name: `maker ${symbol}`,
                  venue: venueOf(symbol),
                  random: random.fork(`maker ${symbol}`),
                  value: () => market.valueOf(contract, week),
                  halfSpread: 5,
                  levels: 3,
                  step: 3,
                  size: [40, 80],
                  skewPerUnit: 0.0005,
                  renewChance: 0.3,
                }),
              ]
            : [],
        ),
        ...[STOCK, ...options.map(({ instrument }) => instrument.symbol)].map(
          (symbol) =>
            new NoiseTrader({
              name: `crowd ${symbol}`,
              venue: venueOf(symbol),
              random: random.fork(`crowd ${symbol}`),
              chance: symbol === STOCK ? 0.5 : 0.1,
              size: [2, 15],
            }),
        ),
      ],
      warmupTicks: 100,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new AlwaysSell(),
};
