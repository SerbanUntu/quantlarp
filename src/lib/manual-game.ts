import { type Venue, venueKey } from "@/domain/instrument";
import type { Level } from "@/levels/level";
import { type Candle, CandleBuilder } from "@/market/candles";
import type { PlayerAction } from "@/market/market-view";
import { Session, type SessionResult } from "@/scoring/session";

export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/** Runs a level in real time for a player who trades through manual trading. */
export class ManualGame {
  readonly session: Session;
  result: SessionResult | null = null;
  isPaused = false;
  speed: Speed = 1;

  private readonly candles = new Map<string, CandleBuilder>();
  private version = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    readonly level: Level,
    seed: string,
  ) {
    this.session = new Session(level, seed);
  }

  /** Gives the candles of one market up to now. */
  candlesOf(venue: Venue): readonly Candle[] {
    const { market } = this.session;
    const key = venueKey(venue);
    const listed = market.instruments.find(({ symbol }) => symbol === venue.symbol)?.listing?.from;
    const first = Math.max(market.firstTick, listed ?? market.firstTick);
    const known =
      this.candles.get(key) ?? new CandleBuilder(market, venue, this.level.candleTicks, first);
    this.candles.set(key, known);
    known.extend();
    return known.candles;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readVersion = (): number => this.version;

  start(): void {
    this.stop();
    if (this.isPaused || this.result) return;
    this.timer = setInterval(() => this.tick(), this.level.tickMillis / this.speed);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  setPaused(isPaused: boolean): void {
    this.isPaused = isPaused;
    this.start();
    this.announce();
  }

  setSpeed(speed: Speed): void {
    this.speed = speed;
    this.start();
    this.announce();
  }

  send(action: PlayerAction): void {
    if (!this.isPaused && !this.result) this.session.market.send(action);
  }

  private tick(): void {
    const { session } = this;
    session.step();
    if (session.isOver) {
      this.stop();
      this.result = session.result();
    }
    this.announce();
  }

  private announce(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }
}
