import type { Level } from "@/levels/level";
import { CandleBuilder } from "@/market/candles";
import type { PlayerAction } from "@/market/market-view";
import { Session, type SessionResult } from "@/scoring/session";

export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/** Runs a level in real time for a player who trades through manual trading. */
export class HandGame {
  readonly session: Session;
  readonly candles: CandleBuilder;
  result: SessionResult | null = null;
  isPaused = false;
  speed: Speed = 1;

  private version = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    readonly level: Level,
    seed: string,
  ) {
    this.session = new Session(level, seed);
    const { market } = this.session;
    const first = market.tape[0]?.tick ?? 0;
    this.candles = new CandleBuilder(level.candleTicks, market.tape[0]?.price ?? 1);
    this.candles.extend(market.tape, first, market.tick);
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
    this.candles.extend(session.market.tape, session.market.tick, session.market.tick);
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
