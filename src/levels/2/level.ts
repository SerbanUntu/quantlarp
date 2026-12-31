import type { Venue } from "@/domain/instrument";
import type { Level } from "@/levels/level";
import type { Desk, SimulatedTrader } from "@/market/market";
import { type MarketView, middleOf, type PlayerAction, type Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, NoiseTrader } from "@/market/traders";

const SYMBOL = "BRVA";
const VENUE: Venue = { exchange: "MAIN", symbol: SYMBOL };
const TICKS = 3000;
const LIMIT = 300;
const HALF_SPREAD = 5;
const STEP_CENTS = 2;
const NOISE_PER_TICK = 0.4;
const PULL = 0.005;

class Anchor implements SimulatedTrader {
  readonly name = "anchor";
  value: number;
  private gap = 0;

  constructor(
    private readonly random: SeededRandom,
    private readonly home: number,
  ) {
    this.value = home;
  }

  act(): void {
    this.gap += this.random.normal() * STEP_CENTS - this.gap * PULL;
    this.value = this.home + this.gap + this.random.normal() * NOISE_PER_TICK;
  }
}

class Momentum implements SimulatedTrader {
  readonly name = "followers";
  private readonly seen: number[] = [];

  constructor(private readonly random: SeededRandom) {}

  act(desk: Desk): void {
    this.seen.push(desk.middle(VENUE));
    const before = this.seen.at(-12);
    const now = this.seen.at(-1);
    if (before === undefined || now === undefined) return;
    const move = now - before;
    if (Math.abs(move) < 10 || !this.random.chance(0.25)) return;
    desk.place(VENUE, move > 0 ? "buy" : "sell", null, this.random.integer(4, 12));
  }
}

function quote(view: MarketView, bid: number, ask: number, size: number): PlayerAction[] {
  const held = view.positions[SYMBOL] ?? 0;
  const actions: PlayerAction[] = [{ kind: "cancel-all" }];
  const toBuy = Math.min(size, LIMIT - held);
  const toSell = Math.min(size, LIMIT + held);
  if (toBuy > 0) {
    actions.push({ kind: "place", venue: VENUE, side: "buy", limit: bid, quantity: toBuy });
  }
  if (toSell > 0) {
    actions.push({ kind: "place", venue: VENUE, side: "sell", limit: ask, quantity: toSell });
  }
  return actions;
}

class Reference implements Strategy {
  private seen = 0;
  private home = 0;

  decide(view: MarketView): PlayerAction[] {
    const book = view.books[0];
    const middle = book ? middleOf(book) : null;
    if (middle === null) return [];
    this.seen += 1;
    this.home += (middle - this.home) / this.seen;
    const held = view.positions[SYMBOL] ?? 0;
    const trust = Math.min(1, this.seen / 200);
    const target = Math.max(-1, Math.min(1, (this.home - middle) / 15)) * LIMIT * trust;
    const lean = Math.max(-10, Math.min(10, (target - held) * 0.015));
    return quote(view, Math.floor(middle - 5 + lean), Math.ceil(middle + 5 + lean), 60);
  }
}

class QuoteBothSides implements Strategy {
  decide(view: MarketView): PlayerAction[] {
    const book = view.books[0];
    const middle = book ? middleOf(book) : null;
    if (middle === null) return [];
    return quote(view, Math.floor(middle - 5), Math.ceil(middle + 5), 10);
  }
}

const STARTER = `class Trader:
    def run(self, state):
        book = state.books["BRVA"]
        position = state.position["BRVA"]
        middle = (book.best_bid + book.best_ask) / 2

        return [
            Order("BRVA", round(middle - 0.05, 2), 10),
            Order("BRVA", round(middle + 0.05, 2), -10),
        ]
`;

export const level2: Level = {
  number: 2,
  title: "Both Sides of the Street",
  topic: "Market making on one stock",
  mode: "bot",
  briefing: [
    "Brava Foods has a wide gap between the best bid and the best ask, because few traders bother with it. A market maker earns that gap by offering to buy a little below the middle and to sell a little above it.",
    "The starting bot already does this, and it is not good enough. Practise, study what the price does and what your position does, and write something better.",
    "You can hold up to 300 shares, or be short up to 300 shares. Orders reach the market one tick later and are replaced on every tick.",
  ],
  hints: [
    "Compare your position with the price over time. When does the starting bot hold the most shares, and is that a good moment to hold them?",
    "Look at the price over the whole session, on a few different markets. It wanders off, but it keeps coming back to the same level. That level is different on every market.",
  ],
  solution:
    "The average of all prices so far is a good estimate of that level. Moving both of your prices up makes you buy more and sell less, and moving both down does the opposite.",
  panels: ["chart"],
  ticks: TICKS,
  tickMillis: 0,
  opensAt: 9 * 3600,
  secondsPerTick: 9,
  candleTicks: 20,
  smallestReference: 15_000,
  goals: { oneStar: 0.55, twoStars: 0.7, threeStars: 0.85, maximumLoss: 50_000 },
  starterCode: STARTER,
  debrief: {
    mechanism: [
      "The price of Brava Foods was tied to a home level that stayed fixed for the whole session. It wandered away from it and was slowly pulled back.",
      "Quoting evenly around the middle earned the gap, but it also filled you up with shares at the wrong times, because trend followers bought from you while the price was rising and sold to you while it was falling.",
      "The reference bot estimated the home level with a slow average of the price. Below it, both quotes moved up, so the bot collected shares while they were cheap. Above it, both quotes moved down, so it sold them again.",
    ],
    realWorld: [
      "Market makers call this skewing. They rarely quote evenly around the middle. They quote around their own fair value, and they shift it depending on what they already hold.",
      "Prices that return to an average are common between related products and over short periods, when a burst of orders pushes the price for a moment.",
    ],
    takeaway:
      "Earning the spread is the easy half of market making. The hard half is deciding which position you are willing to be left with.",
  },
  createMarket(random) {
    const home = 5_000 + random.integer(-20, 20) * 25;
    const anchor = new Anchor(random.fork("anchor"), home);
    return {
      instruments: [{ symbol: SYMBOL, name: "Brava Foods", kind: "stock", positionLimit: LIMIT }],
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0.5, makerFee: 0, delayTicks: 1 }],
      venues: [VENUE],
      startPrices: { [SYMBOL]: home },
      traders: [
        anchor,
        new MarketMaker({
          name: "maker",
          venue: VENUE,
          random: random.fork("maker"),
          value: () => anchor.value,
          halfSpread: HALF_SPREAD,
          levels: 3,
          step: 3,
          size: [30, 70],
          skewPerUnit: 0.004,
          renewChance: 0.5,
        }),
        new Momentum(random.fork("followers")),
        new NoiseTrader({
          name: "crowd",
          venue: VENUE,
          random: random.fork("crowd"),
          chance: 0.12,
          size: [2, 12],
        }),
      ],
      warmupTicks: 200,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new QuoteBothSides(),
};
