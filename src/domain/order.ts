import type { Venue } from "@/domain/instrument";
import { type Price, type Quantity, toPrice, toQuantity } from "@/domain/money";

export type Side = "buy" | "sell";

/** Gives the other side of a trade. */
export function opposite(side: Side): Side {
  return side === "buy" ? "sell" : "buy";
}

/** Gives 1 for a buy and -1 for a sell. */
export function signOf(side: Side): 1 | -1 {
  return side === "buy" ? 1 : -1;
}

/** An order waiting in a book or about to enter one. */
export class Order {
  private left: number;

  private constructor(
    readonly id: number,
    readonly owner: string,
    readonly venue: Venue,
    readonly side: Side,
    readonly limit: Price | null,
    readonly quantity: Quantity,
    readonly tick: number,
  ) {
    this.left = quantity;
  }

  /**
   * Builds an order, where a missing limit means a market order.
   *
   * @param details what to trade, for whom and at which price in cents
   * @return the order
   * @throws if the price or the quantity is not valid
   */
  static create(details: {
    id: number;
    owner: string;
    venue: Venue;
    side: Side;
    limit: number | null;
    quantity: number;
    tick: number;
  }): Order {
    const { id, owner, venue, side, limit, quantity, tick } = details;
    const price = limit === null ? null : toPrice(limit);
    return new Order(id, owner, venue, side, price, toQuantity(quantity), tick);
  }

  get remaining(): number {
    return this.left;
  }

  /**
   * Takes units off the order after a trade.
   *
   * @param units the number of units traded
   * @throws if there are not enough units left
   */
  fill(units: number): void {
    if (units <= 0 || units > this.left) throw new Error("Cannot fill more than what is left");
    this.left -= units;
  }
}

export interface Trade {
  readonly tick: number;
  readonly venue: Venue;
  readonly price: Price;
  readonly quantity: number;
  readonly takerSide: Side;
  readonly maker: string;
  readonly taker: string;
}

export interface NewsItem {
  readonly tick: number;
  readonly headline: string;
  readonly source: string;
}
