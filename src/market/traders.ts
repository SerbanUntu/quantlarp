import type { Venue } from "@/domain/instrument";
import type { Desk, SimulatedTrader } from "@/market/market";
import type { SeededRandom } from "@/market/random";

export interface MarketMakerOptions {
  readonly name: string;
  readonly venue: Venue;
  readonly random: SeededRandom;
  readonly value: () => number;
  readonly halfSpread: number;
  readonly levels: number;
  readonly step: number;
  readonly size: readonly [number, number];
  readonly skewPerUnit: number;
  readonly renewChance: number;
}

/** Quotes both sides around its own idea of the value and leans against its position. */
export class MarketMaker implements SimulatedTrader {
  readonly name: string;
  private lastCentre = Number.NaN;

  constructor(private readonly options: MarketMakerOptions) {
    this.name = options.name;
  }

  act(desk: Desk): void {
    const { venue, random, value, halfSpread, levels, step, size, skewPerUnit, renewChance } =
      this.options;
    if (!desk.isOpen(venue)) return;
    const centre = value() - desk.position(venue.symbol) * skewPerUnit;
    const moved = !(Math.abs(centre - this.lastCentre) < 1);
    if (!moved && !random.chance(renewChance)) return;
    this.lastCentre = centre;
    desk.cancelAll(venue);
    for (let level = 0; level < levels; level++) {
      const distance = halfSpread + level * step;
      const bid = Math.floor(centre - distance);
      const ask = Math.max(1, bid + 1, Math.ceil(centre + distance));
      const bidSize = random.integer(...size) * (level + 1);
      if (bid > 0) desk.place(venue, "buy", bid, bidSize);
      desk.place(venue, "sell", ask, random.integer(...size) * (level + 1));
    }
  }
}

export interface NoiseTraderOptions {
  readonly name: string;
  readonly venue: Venue;
  readonly random: SeededRandom;
  readonly chance: number;
  readonly size: readonly [number, number];
}

/** Buys and sells at random moments for reasons unrelated to the price. */
export class NoiseTrader implements SimulatedTrader {
  readonly name: string;

  constructor(private readonly options: NoiseTraderOptions) {
    this.name = options.name;
  }

  act(desk: Desk): void {
    const { venue, random, chance, size } = this.options;
    if (!desk.isOpen(venue) || !random.chance(chance)) return;
    desk.place(venue, random.chance(0.5) ? "buy" : "sell", null, random.integer(...size));
  }
}

/** Moves its value a little up or down on every tick. */
export class RandomWalk implements SimulatedTrader {
  readonly name = "walk";

  constructor(
    private readonly random: SeededRandom,
    private readonly centsPerTick: number,
    public value: number,
  ) {}

  act(): void {
    this.value += this.random.normal() * this.centsPerTick;
  }
}
