import type { Trade } from "@/domain/order";

export interface Candle {
  readonly tick: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
}

/** Groups trades into candles that each cover the same number of ticks. */
export class CandleBuilder {
  private readonly done: Candle[] = [];
  private read = 0;

  constructor(
    private readonly ticksPerCandle: number,
    private readonly startPrice: number,
  ) {}

  get candles(): readonly Candle[] {
    return this.done;
  }

  /**
   * Adds everything that happened up to a tick.
   *
   * @param tape all trades so far, oldest first
   * @param firstTick the first tick to cover
   * @param lastTick the last tick to cover
   */
  extend(tape: readonly Trade[], firstTick: number, lastTick: number): void {
    for (let tick = firstTick; tick <= lastTick; tick++) {
      const start = Math.floor(tick / this.ticksPerCandle) * this.ticksPerCandle;
      if (this.done.at(-1)?.tick !== start) this.open(start);
      let trade = tape[this.read];
      while (trade && trade.tick <= tick) {
        this.add(trade.price, trade.quantity);
        this.read += 1;
        trade = tape[this.read];
      }
    }
  }

  private open(tick: number): void {
    const price = this.done.at(-1)?.close ?? this.startPrice;
    this.done.push({ tick, open: price, high: price, low: price, close: price, volume: 0 });
  }

  private add(price: number, quantity: number): void {
    const last = this.done.pop();
    if (!last) return;
    const isFirst = last.volume === 0;
    this.done.push({
      tick: last.tick,
      open: isFirst ? price : last.open,
      high: isFirst ? price : Math.max(last.high, price),
      low: isFirst ? price : Math.min(last.low, price),
      close: price,
      volume: last.volume + quantity,
    });
  }
}
