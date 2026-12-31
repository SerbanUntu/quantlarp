import type { Exchange, Instrument, Venue } from "@/domain/instrument";
import type { NewsItem, Side, Trade } from "@/domain/order";
import type { BookLevel } from "@/market/order-book";

export interface BookView {
  readonly venue: Venue;
  readonly bids: readonly BookLevel[];
  readonly asks: readonly BookLevel[];
}

export interface OpenOrder {
  readonly id: number;
  readonly venue: Venue;
  readonly side: Side;
  readonly price: number;
  readonly quantity: number;
}

export interface MarketView {
  readonly tick: number;
  readonly ticks: number;
  readonly instruments: readonly Instrument[];
  readonly exchanges: readonly Exchange[];
  readonly books: readonly BookView[];
  readonly trades: readonly Trade[];
  readonly news: readonly NewsItem[];
  readonly positions: Readonly<Record<string, number>>;
  readonly cash: number;
  readonly openOrders: readonly OpenOrder[];
}

export type PlayerAction =
  | {
      readonly kind: "place";
      readonly venue: Venue;
      readonly side: Side;
      readonly limit: number | null;
      readonly quantity: number;
    }
  | { readonly kind: "cancel"; readonly id: number }
  | { readonly kind: "cancel-all" };

export interface Strategy {
  decide(view: MarketView): PlayerAction[];
}

/** Gives the price halfway between the best bid and the best ask, or null if a side is empty. */
export function middleOf({ bids, asks }: BookView): number | null {
  const bid = bids[0];
  const ask = asks[0];
  return bid && ask ? (bid.price + ask.price) / 2 : null;
}
