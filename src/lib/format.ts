import type { Level } from "@/levels/level";

function grouped(value: number, decimals: number): string {
  const [whole = "0", rest] = Math.abs(value).toFixed(decimals).split(".");
  const spaced = whole.replace(/\B(?=(\d{3})+$)/g, "\u00a0");
  return rest ? `${spaced}.${rest}` : spaced;
}

/** Writes a price in cents as euros, such as `100.25`. */
export function formatPrice(cents: number): string {
  return grouped(cents / 100, 2);
}

/** Writes a profit in cents with its sign, such as `+120.50 €`. */
export function formatProfit(cents: number): string {
  const rounded = Math.round(cents);
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  return `${sign}${grouped(rounded / 100, 2)}\u00a0€`;
}

/** Writes an amount in cents without decimals, such as `300 €`. */
export function formatAmount(cents: number): string {
  return `${cents < 0 ? "-" : ""}${grouped(cents / 100, 0)}\u00a0€`;
}

/** Writes a position with its sign, such as `+40`. */
export function formatPosition(quantity: number): string {
  return `${quantity > 0 ? "+" : quantity < 0 ? "-" : ""}${grouped(quantity, 0)}`;
}

export function formatShare(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/** Gives the seconds since midnight in market time. */
export function secondsAt({ opensAt, secondsPerTick }: Level, tick: number): number {
  return opensAt + tick * secondsPerTick;
}

/** Writes the market time of a tick, such as `09:30`, or `Day 12` in levels that count days. */
export function formatClock(level: Level, tick: number): string {
  return formatSeconds(level, secondsAt(level, tick));
}

/** Writes how much market time a candle covers, such as `3 minute candles`. */
export function formatCandleLength({ candleTicks, secondsPerTick }: Level): string {
  const minutes = (candleTicks * secondsPerTick) / 60;
  return minutes < 60 ? `${minutes} minute candles` : `${minutes / 60} hour candles`;
}

/** Writes a volatility, such as `20.5%`. */
export function formatVolatility(volatility: number): string {
  return `${(volatility * 100).toFixed(1)}%`;
}

export function formatSeconds({ countsDays }: Level, seconds: number): string {
  if (countsDays) return `Day ${Math.floor(seconds / 86_400) + 1}`;
  const minutes = Math.floor(seconds / 60);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}
