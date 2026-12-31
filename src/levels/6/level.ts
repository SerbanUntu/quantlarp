import type { Venue } from "@/domain/instrument";
import type { Level } from "@/levels/level";
import { middleFor, moveTo, PositionKeeper } from "@/levels/orders";
import type { SimulatedTrader } from "@/market/market";
import type { MarketView, PlayerAction, Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";
import { MarketMaker, NoiseTrader, RandomWalk } from "@/market/traders";

const BASKET = "BRKF";
const PARTS = [
  { symbol: "BREAD", name: "Breda Bakeries", units: 3, start: 4_000, walk: 1.1 },
  { symbol: "HONEY", name: "Honeywood Farms", units: 2, start: 2_500, walk: 0.8 },
  { symbol: "COFFE", name: "Coffers Roasting", units: 1, start: 6_000, walk: 1.8 },
] as const;
const TICKS = 3000;
const BASKET_LIMIT = 100;
const EXTRA = 140;
const BAND = 90;

function venueOf(symbol: string): Venue {
  return { exchange: "MAIN", symbol };
}

class BasketGap implements SimulatedTrader {
  readonly name = "basket gap";
  value: number;
  private isClosing = false;

  constructor(private readonly random: SeededRandom) {
    this.value = random.between(-0.5, 0.5) * BAND;
  }

  act(): void {
    if (Math.abs(this.value) > BAND) this.isClosing = true;
    if (Math.abs(this.value) < BAND * 0.08) this.isClosing = false;
    if (this.isClosing) this.value *= 0.94;
    this.value += this.random.normal() * (this.isClosing ? 1.5 : 6.5);
  }
}

function gapOf(view: MarketView): number | null {
  let gap = middleFor(view, BASKET);
  for (const { symbol, units } of PARTS) {
    const middle = middleFor(view, symbol);
    if (gap === null || middle === null) return null;
    gap -= units * middle;
  }
  return gap;
}

class Reference implements Strategy {
  private readonly keeper = new PositionKeeper();
  private wanted = 0;

  decide(view: MarketView): PlayerAction[] {
    const gap = gapOf(view);
    if (gap === null) return [];
    const extra = gap - EXTRA;
    const side = -Math.sign(extra);
    if (Math.abs(extra) > BAND * 0.75) this.wanted = side * BASKET_LIMIT;
    else if (this.wanted !== 0 && side * this.wanted <= 0) this.wanted = 0;
    return [
      ...this.keeper.move(view, venueOf(BASKET), this.wanted),
      ...PARTS.flatMap(({ symbol, units }) =>
        this.keeper.move(view, venueOf(symbol), -units * this.wanted),
      ),
    ];
  }
}

class ExpectNoGap implements Strategy {
  decide(view: MarketView): PlayerAction[] {
    const gap = gapOf(view);
    if (gap === null || Math.abs(gap) < 30) return [];
    return moveTo(view, venueOf(BASKET), -Math.sign(gap) * BASKET_LIMIT);
  }
}

const STARTER = `PARTS = {"BREAD": 3, "HONEY": 2, "COFFE": 1}


def middle(book):
    return (book.best_bid + book.best_ask) / 2


class Trader:
    def run(self, state):
        basket = middle(state.books["BRKF"])
        parts = sum(units * middle(state.books[symbol]) for symbol, units in PARTS.items())
        gap = basket - parts

        if gap > 0.30:
            target = -100
        elif gap < -0.30:
            target = 100
        else:
            return []

        return [Order("BRKF", None, target - state.position["BRKF"])]
`;

export const level6: Level = {
  number: 6,
  title: "Breakfast Basket",
  topic: "Baskets and their parts",
  mode: "bot",
  briefing: [
    "The Breakfast Fund (BRKF) is a basket that trades like a stock. Each share of it stands for 3 shares of Breda Bakeries (BREAD), 2 of Honeywood Farms (HONEY) and 1 of Coffers Roasting (COFFE). All four trade on the same exchange.",
    "The starting bot sells the basket when it costs more than its parts and buys it when it costs less. It loses money more often than you would expect.",
    "You can hold or be short up to 100 baskets, 300 shares of BREAD, 200 of HONEY and 100 of COFFE. Orders reach the market one tick later.",
  ],
  hints: [
    "Print the price of the basket minus the price of its parts on a few practise markets. Around which value does it move?",
    "The basket normally costs a fixed amount more than its parts. It drifts away from that amount without any pull, until something brings it back. How far does it usually get? And what else changes the profit of your bot while you wait?",
  ],
  solution:
    "The basket normally costs 1.40 more than its parts. When it is about 0.90 away from that, a professional trader brings it back within a minute. Trade only when it is close to that point, and take the opposite position in the parts, so that you do not care where the whole market goes.",
  panels: ["chart"],
  ticks: TICKS,
  tickMillis: 0,
  opensAt: 9 * 3600,
  secondsPerTick: 9,
  candleTicks: 20,
  smallestReference: 15_000,
  goals: { oneStar: 0.25, twoStars: 0.5, threeStars: 0.75, maximumLoss: 100_000 },
  starterCode: STARTER,
  debrief: {
    mechanism: [
      "The basket normally cost 1.40 more than its parts, because it also holds cash and saves investors the work of buying three stocks. A bot that expected no difference at all was short for almost the whole session.",
      "Orders from ordinary investors pushed the basket away from that level, and small differences stayed for a long time. Nobody corrected them, since doing so cost more than it earned.",
      "Only when the difference reached about 0.90 did a professional trader step in, and then it closed quickly. The reference bot waited for differences close to that point, traded the basket against all three parts, and closed everything at the normal level.",
    ],
    realWorld: [
      "Funds that trade on an exchange are kept in line by authorised participants. They can swap a bundle of the parts for new shares of the fund, or the other way around. The swap has a cost, so they only act when the difference is larger than that.",
      "Trading a basket against its parts is known as index arbitrage or statistical arbitrage. The position in the parts is a hedge. It removes the risk of the market and leaves only the difference you want to trade.",
    ],
    takeaway:
      "A price difference is only an opportunity if somebody has a reason to close it. Find out who that is and what it costs them.",
  },
  createMarket(random) {
    const parts = PARTS.map((part) => {
      const start = part.start + random.integer(-20, 20) * 10;
      return { ...part, start, value: new RandomWalk(random.fork(part.symbol), part.walk, start) };
    });
    const gap = new BasketGap(random.fork("gap"));
    const basketValue = () =>
      parts.reduce((sum, { units, value }) => sum + units * value.value, EXTRA + gap.value);
    const crowd = (symbol: string, chance: number) =>
      new NoiseTrader({
        name: `crowd ${symbol}`,
        venue: venueOf(symbol),
        random: random.fork(`crowd ${symbol}`),
        chance,
        size: [2, 25],
      });
    return {
      instruments: [
        {
          symbol: BASKET,
          name: "Breakfast Fund",
          kind: "basket",
          positionLimit: BASKET_LIMIT,
        },
        ...parts.map(({ symbol, name, units }) => ({
          symbol,
          name,
          kind: "stock" as const,
          positionLimit: units * BASKET_LIMIT,
        })),
      ],
      exchanges: [{ id: "MAIN", name: "Main Exchange", takerFee: 0, makerFee: 0, delayTicks: 1 }],
      venues: [BASKET, ...parts.map(({ symbol }) => symbol)].map(venueOf),
      startPrices: Object.fromEntries([
        [BASKET, Math.round(basketValue())],
        ...parts.map(({ symbol, start }) => [symbol, start]),
      ]),
      traders: [
        ...parts.map(({ value }) => value),
        gap,
        new MarketMaker({
          name: "basket maker",
          venue: venueOf(BASKET),
          random: random.fork("basket maker"),
          value: basketValue,
          halfSpread: 5,
          levels: 3,
          step: 2,
          size: [40, 90],
          skewPerUnit: 0.002,
          renewChance: 0.5,
        }),
        ...parts.map(
          ({ symbol, value }) =>
            new MarketMaker({
              name: `maker ${symbol}`,
              venue: venueOf(symbol),
              random: random.fork(`maker ${symbol}`),
              value: () => value.value,
              halfSpread: 1,
              levels: 4,
              step: 1,
              size: [80, 180],
              skewPerUnit: 0.0005,
              renewChance: 0.5,
            }),
        ),
        crowd(BASKET, 0.4),
        ...parts.map(({ symbol }) => crowd(symbol, 0.3)),
      ],
      warmupTicks: 200,
    };
  },
  createReference: () => new Reference(),
  createSimple: () => new ExpectNoGap(),
};
