import type { Venue } from "@/domain/instrument";
import type { Level } from "@/levels/level";
import { bookOf } from "@/levels/orders";
import { type Desk, PLAYER, type SimulatedTrader } from "@/market/market";
import type { MarketView, PlayerAction, Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, RandomWalk } from "@/market/traders";

const SYMBOL = "MRDN";
const VENUE: Venue = { exchange: "MAIN", symbol: SYMBOL };
const TICKS = 3000;
const ORDER = 4000;
const COMMISSION = 12;
const PENALTY = 60;
const VOLUME_MEMORY = 40;
const ACCEPTED_SHARE = 0.15;

class Activity implements SimulatedTrader {
  readonly name = "crowd";
  private readonly bursts: readonly { from: number; until: number; chance: number }[];

  constructor(private readonly random: SeededRandom) {
    const first = random.integer(150, 500);
    this.bursts = [0, 1, 2, 3].map((index) => {
      const from = first + index * 700 + random.integer(-100, 100);
      return { from, until: from + random.integer(180, 280), chance: random.between(1.7, 2.3) };
    });
  }

  act(desk: Desk): void {
    const burst = this.bursts.find(({ from, until }) => desk.tick >= from && desk.tick < until);
    let chance = burst?.chance ?? 0.13;
    while (chance > 0) {
      if (this.random.chance(chance)) {
        const side = this.random.chance(0.5) ? "buy" : "sell";
        desk.place(VENUE, side, null, this.random.integer(5, 45));
      }
      chance -= 1;
    }
  }
}

class CautiousDealers implements SimulatedTrader {
  readonly name = "dealers";
  private othersPerTick = 4;
  private playerPerTick = 0;
  private worry = 0;

  constructor(private readonly walk: RandomWalk) {}

  get value(): number {
    return this.walk.value + this.worry;
  }

  act(desk: Desk): void {
    let own = 0;
    let others = 0;
    for (const { taker, maker, takerSide, quantity } of desk.tradesLastTick()) {
      if (taker === PLAYER) own += takerSide === "buy" ? quantity : -quantity;
      else {
        others += quantity;
        if (maker === PLAYER) own += takerSide === "sell" ? quantity : -quantity;
      }
    }
    this.othersPerTick += (others - this.othersPerTick) / VOLUME_MEMORY;
    this.playerPerTick += (own - this.playerPerTick) / VOLUME_MEMORY;
    const accepted = this.othersPerTick * ACCEPTED_SHARE;
    const excess = Math.max(0, Math.abs(this.playerPerTick) - accepted);
    this.worry += Math.sign(this.playerPerTick) * excess * 0.12;
    this.worry *= 0.996;
  }
}

class Reference implements Strategy {
  private readonly volumes: number[] = [];

  decide(view: MarketView): PlayerAction[] {
    const book = bookOf(view, SYMBOL);
    const bid = book?.bids[0];
    const ask = book?.asks[0];
    if (!bid || !ask) return [];
    const others = view.trades.filter(({ taker }) => taker !== PLAYER);
    this.volumes.push(others.reduce((sum, { quantity }) => sum + quantity, 0));
    const recent = this.volumes.slice(-40);
    const perTick = recent.reduce((sum, value) => sum + value, 0) / recent.length;
    const missing = -(view.positions[SYMBOL] ?? 0);
    const left = view.ticks - view.tick - 5;
    if (missing <= 0) return [{ kind: "cancel-all" }];
    const isLate = left < missing / 20;
    const wanted = isLate ? missing / Math.max(1, left) : perTick * 0.12;
    const quantity = Math.min(missing, Math.floor(wanted));
    const actions: PlayerAction[] = [{ kind: "cancel-all" }];
    if (quantity > 0) {
      actions.push({ kind: "place", venue: VENUE, side: "buy", limit: ask.price, quantity });
    }
    return actions;
  }
}

class SpreadEvenly implements Strategy {
  decide(view: MarketView): PlayerAction[] {
    const missing = -(view.positions[SYMBOL] ?? 0);
    const quantity = Math.min(
      missing,
      Math.ceil(missing / Math.max(1, view.ticks - view.tick - 5)),
    );
    if (quantity <= 0) return [];
    return [{ kind: "place", venue: VENUE, side: "buy", limit: null, quantity }];
  }
}

const STARTER = `import math


class Trader:
    def run(self, state):
        missing = -state.position["MRDN"]
        ticks_left = max(1, state.ticks - state.tick - 5)
        quantity = min(missing, math.ceil(missing / ticks_left))

        if quantity <= 0:
            return []
        return [Order("MRDN", None, quantity)]
`;

export const level10: Level = {
  number: 10,
  title: "Four Thousand Shares",
  topic: "Filling a large customer order",
  mode: "bot",
  briefing: [
    "A customer bought 4 000 shares of Meridian Rail (MRDN) from you before the open, at the opening price plus 0.12 per share. You do not have the shares yet, so you start with a position of -4 000 and a profit of 480 €.",
    "Buy the shares before the session ends. Every share that you are still missing then, or that you bought too many, costs an extra 0.60. What you keep of the 480 € depends on how well you buy.",
    "The starting bot buys the same small number of shares on every tick. It always finishes, but the price runs away from it. Orders reach the market one tick later.",
  ],
  hints: [
    "Buy everything at once, then buy nothing at all, and compare the charts of the same practise market. How much of the rise did you cause yourself?",
    "The market is not equally busy all the time. Add up the quantities in state.trades and look at when they are large. Then compare what 100 shares cost you in a quiet and in a busy stretch.",
  ],
  solution:
    "Dealers raise their prices when one buyer makes up a large part of the trading. Up to about 15% of the recent volume of the others, they do not mind. Follow the volume of the last 25 to 40 ticks, buy that share of it, and rest while the market is quiet.",
  panels: ["chart"],
  ticks: TICKS,
  tickMillis: 0,
  opensAt: 9 * 3600,
  secondsPerTick: 9,
  candleTicks: 20,
  smallestReference: 20_000,
  goals: { oneStar: 0.3, twoStars: 0.55, threeStars: 0.8, maximumLoss: 200_000 },
  starterCode: STARTER,
  debrief: {
    mechanism: [
      "The dealers in Meridian Rail watched how much of the trading came from a single buyer. As long as it was below about 15% of the recent volume, they kept their prices. Above that, they raised them further with every share, and it took a long time for the prices to come back down.",
      "Trading came in four busy stretches, with little in between. Buying evenly over time was cheap in the busy stretches, but in the quiet ones the bot was almost the only buyer, and the dealers noticed.",
      "The reference bot bought a fixed share of the volume of the others. It rested when the market was quiet and bought most of the shares in the busy stretches.",
    ],
    realWorld: [
      "This is called a percentage of volume or POV order, and it is one of the standard tools of execution desks. Orders spread evenly over time are called TWAP orders, and orders that follow the usual volume of the day are called VWAP orders.",
      "The rise in price caused by your own buying is called market impact. For large investors it costs far more than fees, and whole teams work on estimating and lowering it.",
    ],
    takeaway:
      "The price you see is the price for a few shares. The market sets a different one when it notices how many you need.",
  },
  createMarket(random) {
    const start = 7_000 + random.integer(-20, 20) * 25;
    const walk = new RandomWalk(random.fork("walk"), 0.05, start);
    const dealers = new CautiousDealers(walk);
    return {
      instruments: [{ symbol: SYMBOL, name: "Meridian Rail", kind: "stock", positionLimit: ORDER }],
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0, makerFee: 0, delayTicks: 1 }],
      venues: [VENUE],
      startPrices: { [SYMBOL]: start },
      agreed: { symbol: SYMBOL, quantity: -ORDER, price: start + COMMISSION },
      closingPenalty: { symbol: SYMBOL, perUnit: PENALTY },
      traders: [
        walk,
        dealers,
        new MarketMaker({
          name: "maker",
          venue: VENUE,
          random: random.fork("maker"),
          value: () => dealers.value,
          halfSpread: 2,
          levels: 6,
          step: 1,
          size: [15, 35],
          skewPerUnit: 0,
          renewChance: 0.5,
        }),
        new Activity(random.fork("crowd")),
      ],
      warmupTicks: 100,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new SpreadEvenly(),
};
