import type { Venue } from "@/domain/instrument";
import { type BookView, type MarketView, middleOf, type PlayerAction } from "@/market/market-view";

/**
 * Gives the market order that brings a position to a target.
 *
 * @param view the market as the strategy sees it
 * @param venue the instrument and the exchange to trade on
 * @param target the wanted position
 * @return one order, or nothing if the position is already right
 */
export function moveTo(view: MarketView, venue: Venue, target: number): PlayerAction[] {
  const change = target - (view.positions[venue.symbol] ?? 0);
  if (change === 0) return [];
  const side = change > 0 ? "buy" : "sell";
  return [{ kind: "place", venue, side, limit: null, quantity: Math.abs(change) }];
}

/** Finds the book of an instrument, on one exchange or on the first that has it. */
export function bookOf(view: MarketView, symbol: string, exchange?: string): BookView | undefined {
  return view.books.find(
    ({ venue }) =>
      venue.symbol === symbol && (exchange === undefined || venue.exchange === exchange),
  );
}

/** Gives the middle price of an instrument, or null if one side of its book is empty. */
export function middleFor(view: MarketView, symbol: string, exchange?: string): number | null {
  const book = bookOf(view, symbol, exchange);
  return book ? middleOf(book) : null;
}

/** Keeps a number between two bounds. */
export function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

const RESEND_TICKS = 9;

/** Moves positions to their targets without repeating orders that are still on their way. */
export class PositionKeeper {
  private readonly sent = new Map<string, { target: number; tick: number }>();

  /**
   * Gives the orders for one instrument.
   *
   * @param view the market as the strategy sees it
   * @param venue the instrument and the exchange to trade on
   * @param target the wanted position
   * @return one order, or nothing if it was sent a moment ago or is not needed
   */
  move(view: MarketView, venue: Venue, target: number): PlayerAction[] {
    const last = this.sent.get(venue.symbol);
    if (last?.target === target && view.tick - last.tick < RESEND_TICKS) return [];
    const orders = moveTo(view, venue, target);
    if (orders.length > 0) this.sent.set(venue.symbol, { target, tick: view.tick });
    return orders;
  }
}
