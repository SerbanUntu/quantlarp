import type { Venue } from "@/domain/instrument";
import type { NewsItem } from "@/domain/order";
import type { Level } from "@/levels/level";
import type { Desk, SimulatedTrader } from "@/market/market";
import type { MarketView, PlayerAction, Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, NoiseTrader } from "@/market/traders";

const SYMBOL = "HELX";
const VENUE: Venue = { exchange: "MAIN", symbol: SYMBOL };
const TICKS = 600;
const LIMIT = 100;
const WIRE = "Continental Wire";
const CHATTER = "Market Chatter";

type Mood = 1 | -1;

const WIRE_NEWS: Record<Mood, readonly string[]> = {
  1: [
    "Helix Pumps wins a five year supply contract",
    "Helix Pumps raises its profit forecast for the year",
    "Regulator clears the new Helix Pumps factory",
    "Helix Pumps reports record orders from shipyards",
    "Helix Pumps settles its patent dispute on good terms",
  ],
  [-1]: [
    "Helix Pumps recalls a popular pump model",
    "Helix Pumps cuts its profit forecast for the year",
    "Fire stops production at the main Helix Pumps plant",
    "Helix Pumps loses its largest customer",
    "Finance chief of Helix Pumps resigns without notice",
  ],
};

const CHATTER_NEWS: Record<Mood, readonly string[]> = {
  1: [
    "Everyone on the forum is buying Helix Pumps",
    "Helix Pumps to the moon, says popular trading channel",
    "Rumour: a giant wants to buy Helix Pumps",
    "Chart fans see a golden pattern in Helix Pumps",
    "Influencer calls Helix Pumps the stock of the decade",
  ],
  [-1]: [
    "Forum users say Helix Pumps is finished",
    "Rumour: Helix Pumps is hiding large losses",
    "Popular trading channel tells viewers to dump Helix Pumps",
    "Chart fans see a crash pattern in Helix Pumps",
    "Influencer closes his whole Helix Pumps position",
  ],
};

const FILLER = [
  "Copper prices little changed in quiet trading",
  "Port workers and employers resume talks",
  "Central bank publishes its regular bulletin",
  "Rail operator updates its winter timetable",
  "Trade fair opens with more visitors than last year",
];

const WIRE_TICKS = 50;
const SPIKE_RISE_TICKS = 8;
const SPIKE_FALL_TICKS = 40;

interface Event {
  readonly tick: number;
  readonly item: Omit<NewsItem, "tick">;
  readonly kind: "wire" | "chatter" | "filler";
  readonly change: number;
}

function planEvents(random: SeededRandom): Event[] {
  const headlines = {
    wire: { 1: random.shuffle(WIRE_NEWS[1]), [-1]: random.shuffle(WIRE_NEWS[-1]) },
    chatter: { 1: random.shuffle(CHATTER_NEWS[1]), [-1]: random.shuffle(CHATTER_NEWS[-1]) },
    filler: random.shuffle(FILLER),
  };
  const kinds = random.shuffle([
    "wire",
    "wire",
    "wire",
    "wire",
    "chatter",
    "chatter",
    "chatter",
    "chatter",
  ] as const);
  const events: Event[] = [];
  let tick = random.integer(20, 32);
  for (const [index, kind] of kinds.entries()) {
    const mood: Mood = random.chance(0.5) ? 1 : -1;
    const headline = headlines[kind][mood].pop() ?? "";
    const source = kind === "wire" ? WIRE : CHATTER;
    const change = mood * random.between(120, 200);
    events.push({ tick, item: { headline, source }, kind, change });
    if (index % 2 === 0) {
      const filler = headlines.filler.pop() ?? "";
      events.push({
        tick: tick + random.integer(34, 44),
        item: { headline: filler, source: random.pick([WIRE, CHATTER]) },
        kind: "filler",
        change: 0,
      });
    }
    tick += random.integer(62, 72);
  }
  return events;
}

function effectOf({ tick, kind, change }: Event, now: number): number {
  const age = now - tick;
  if (age <= 0 || kind === "filler") return 0;
  if (kind === "wire") return change * Math.min(1, age / WIRE_TICKS);
  if (age <= SPIKE_RISE_TICKS) return (change * age) / SPIKE_RISE_TICKS;
  return change * Math.max(0, 1 - (age - SPIKE_RISE_TICKS) / SPIKE_FALL_TICKS);
}

class Newsroom implements SimulatedTrader {
  readonly name = "newsroom";
  value: number;
  private drift: number;

  constructor(
    private readonly random: SeededRandom,
    private readonly events: readonly Event[],
    start: number,
  ) {
    this.drift = start;
    this.value = start;
  }

  act(desk: Desk): void {
    this.drift += this.random.normal() * 1.6;
    for (const event of this.events) {
      if (event.tick === desk.tick) desk.publish(event.item.headline, event.item.source);
    }
    this.value =
      this.drift + this.events.reduce((sum, event) => sum + effectOf(event, desk.tick), 0);
  }
}

function goTo(view: MarketView, target: number): PlayerAction[] {
  const change = target - (view.positions[SYMBOL] ?? 0);
  if (change === 0) return [];
  const side = change > 0 ? "buy" : "sell";
  return [{ kind: "place", venue: VENUE, side, limit: null, quantity: Math.abs(change) }];
}

function moodOf(headline: string): Mood | null {
  for (const mood of [1, -1] as const) {
    if (WIRE_NEWS[mood].includes(headline) || CHATTER_NEWS[mood].includes(headline)) return mood;
  }
  return null;
}

class Reference implements Strategy {
  private plan: { tick: number; target: number }[] = [];

  decide(view: MarketView): PlayerAction[] {
    for (const { headline, source } of view.news) {
      const mood = moodOf(headline);
      if (mood === null) continue;
      const wire = source === WIRE;
      this.plan = wire
        ? [
            { tick: view.tick + 3, target: mood * LIMIT },
            { tick: view.tick + WIRE_TICKS, target: 0 },
          ]
        : [
            { tick: view.tick + SPIKE_RISE_TICKS + 1, target: -mood * LIMIT },
            { tick: view.tick + SPIKE_RISE_TICKS + SPIKE_FALL_TICKS, target: 0 },
          ];
    }
    const step = this.plan.find(({ tick }) => tick === view.tick);
    return step ? goTo(view, step.target) : [];
  }
}

class BelieveEverything implements Strategy {
  private closeAt = Number.POSITIVE_INFINITY;
  private target = 0;
  private openAt = Number.POSITIVE_INFINITY;

  decide(view: MarketView): PlayerAction[] {
    for (const { headline } of view.news) {
      const mood = moodOf(headline);
      if (mood === null) continue;
      this.target = mood * LIMIT;
      this.openAt = view.tick + 6;
      this.closeAt = view.tick + 50;
    }
    if (view.tick === this.openAt) return goTo(view, this.target);
    if (view.tick === this.closeAt) return goTo(view, 0);
    return [];
  }
}

export const level1: Level = {
  number: 1,
  title: "Morning Headlines",
  topic: "News feed for one stock",
  mode: "manual",
  briefing: [
    "You trade a single stock, Helix Pumps, from the opening bell until the early afternoon.",
    "Headlines arrive from two sources while the market is open. Some of them matter to the price and some do not.",
    "You can hold up to 100 shares, or be short up to 100 shares. Whatever you still hold at the end is valued at the middle price.",
  ],
  hints: [
    "Not every headline means what it says. Let the first few pass, and watch the price for an hour after each one.",
    "What a headline says tells you where the price goes first. Who published it tells you what happens after that.",
    "After good or bad news from Continental Wire, the price keeps moving for about 25 minutes and then stays there. After Market Chatter, it jumps for about 4 minutes and then slides back to where it was.",
  ],
  panels: ["chart", "news"],
  ticks: TICKS,
  tickMillis: 500,
  opensAt: 9 * 3600,
  secondsPerTick: 30,
  candleTicks: 6,
  smallestReference: 30_000,
  goals: { oneStar: 0.25, twoStars: 0.5, threeStars: 0.75, maximumLoss: 30_000 },
  starterCode: null,
  debrief: {
    mechanism: [
      "Headlines from Continental Wire carried real information. The price moved towards its new level over about 25 minutes of market time and stayed there, so buying or selling soon after the headline paid off.",
      "Headlines from Market Chatter carried none. Excited traders pushed the price for about 4 minutes, and it then slid all the way back. The profit was in waiting for the push to end and trading against it.",
      "The remaining headlines had no effect at all.",
    ],
    realWorld: [
      "Prices often react to company news too slowly at first, because large investors need time to read it, decide and buy. This is known as post-announcement drift.",
      "Rumours and hype cause moves that nobody with deep pockets supports, so they tend to reverse. News trading desks spend much of their effort on scoring how reliable each source is.",
    ],
    takeaway:
      "Before you trade on information, ask whether it is new, whether it is true, and whether the price already contains it.",
  },
  createMarket(random) {
    const start = 10_000 + random.integer(-20, 20) * 50;
    const newsroom = new Newsroom(random.fork("value"), planEvents(random.fork("events")), start);
    return {
      instruments: [{ symbol: SYMBOL, name: "Helix Pumps", kind: "stock", positionLimit: LIMIT }],
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0, makerFee: 0, delayTicks: 1 }],
      venues: [VENUE],
      startPrices: { [SYMBOL]: start },
      traders: [
        newsroom,
        new MarketMaker({
          name: "maker",
          venue: VENUE,
          random: random.fork("maker"),
          value: () => newsroom.value,
          halfSpread: 4,
          levels: 4,
          step: 3,
          size: [40, 90],
          skewPerUnit: 0.01,
          renewChance: 0.3,
        }),
        new NoiseTrader({
          name: "crowd",
          venue: VENUE,
          random: random.fork("crowd"),
          chance: 0.6,
          size: [2, 40],
        }),
      ],
      warmupTicks: 120,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new BelieveEverything(),
};
