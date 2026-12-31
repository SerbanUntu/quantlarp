import { type Venue, venueKey } from "@/domain/instrument";
import type { Market } from "@/market/market";

export interface Candle {
  readonly tick: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
}

/** Turns one market into candles, from its trades or, if there are multiple markets, mainly its middle price. */
export class CandleBuilder {
  private readonly done: Candle[] = [];
  private readonly key: string;
  private readonly usesMiddle: boolean;
  private read = 0;
  private next: number;

  /**
   * Prepares the candles of one market.
   *
   * @param market the exchanges and their trades
   * @param venue the instrument and exchange to draw
   * @param ticksPerCandle how many ticks each candle covers
   * @param firstTick the first tick to draw
   */
  constructor(
    private readonly market: Market,
    private readonly venue: Venue,
    private readonly ticksPerCandle: number,
    firstTick: number,
  ) {
    this.key = venueKey(venue);
    this.usesMiddle = market.venues.length > 1;
    this.next = firstTick;
    while ((market.tape[this.read]?.tick ?? firstTick) < firstTick) this.read += 1;
  }

  get candles(): readonly Candle[] {
    return this.done;
  }

  /** Adds everything that happened since the last call. */
  extend(): void {
    const { market, usesMiddle, ticksPerCandle } = this;
    for (; this.next <= market.tick; this.next++) {
      const start = Math.floor(this.next / ticksPerCandle) * ticksPerCandle;
      if (this.done.at(-1)?.tick !== start) this.open(start);
      if (usesMiddle) this.touch(market.middleAt(this.venue, this.next));
      let trade = market.tape[this.read];
      while (trade && trade.tick <= this.next) {
        if (venueKey(trade.venue) === this.key) this.add(trade.price, trade.quantity);
        this.read += 1;
        trade = market.tape[this.read];
      }
    }
  }

  private open(tick: number): void {
    const previous = this.done.at(-1)?.close;
    const price = previous ?? this.market.middleAt(this.venue, this.next);
    this.done.push({ tick, open: price, high: price, low: price, close: price, volume: 0 });
  }

  private touch(price: number): void {
    const last = this.done.pop();
    if (!last) return;
    const { high, low } = last;
    this.done.push({
      ...last,
      high: Math.max(high, price),
      low: Math.min(low, price),
      close: price,
    });
  }

  private add(price: number, quantity: number): void {
    const last = this.done.pop();
    if (!last) return;
    const volume = last.volume + quantity;
    if (this.usesMiddle) {
      const high = Math.max(last.high, price);
      this.done.push({ ...last, high, low: Math.min(last.low, price), volume });
      return;
    }
    const isFirst = last.volume === 0;
    this.done.push({
      tick: last.tick,
      open: isFirst ? price : last.open,
      high: isFirst ? price : Math.max(last.high, price),
      low: isFirst ? price : Math.min(last.low, price),
      close: price,
      volume,
    });
  }
}
