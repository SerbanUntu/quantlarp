import type { Price } from "@/domain/money";
import { type Order, opposite, type Side } from "@/domain/order";

export interface BookLevel {
  readonly price: Price;
  readonly quantity: number;
}

export interface Match {
  readonly maker: Order;
  readonly price: Price;
  readonly quantity: number;
}

/** The waiting orders for one instrument on one exchange, by price and then by time. */
export class OrderBook {
  private readonly waiting: Record<Side, Order[]> = { buy: [], sell: [] };

  /**
   * Matches an order against the book and keeps the rest if it has a limit.
   *
   * @param order the new order
   * @return the matches, in the order they happened
   */
  place(order: Order): Match[] {
    const others = this.waiting[opposite(order.side)];
    const matches: Match[] = [];
    while (order.remaining > 0) {
      const maker = others[0];
      if (!maker || maker.limit === null || !this.crosses(order, maker.limit)) break;
      if (maker.owner === order.owner) {
        others.shift();
        continue;
      }
      const quantity = Math.min(order.remaining, maker.remaining);
      order.fill(quantity);
      maker.fill(quantity);
      if (maker.remaining === 0) others.shift();
      matches.push({ maker, price: maker.limit, quantity });
    }
    if (order.remaining > 0 && order.limit !== null) this.rest(order, order.limit);
    return matches;
  }

  cancel(id: number): void {
    for (const side of ["buy", "sell"] as const) {
      const index = this.waiting[side].findIndex((order) => order.id === id);
      if (index >= 0) this.waiting[side].splice(index, 1);
    }
  }

  cancelAll(owner: string): void {
    for (const side of ["buy", "sell"] as const) {
      this.waiting[side] = this.waiting[side].filter((order) => order.owner !== owner);
    }
  }

  clear(): void {
    this.waiting.buy = [];
    this.waiting.sell = [];
  }

  ordersOf(owner: string): Order[] {
    return [...this.waiting.buy, ...this.waiting.sell].filter((order) => order.owner === owner);
  }

  /**
   * Gives the best price on one side.
   *
   * @param side the side of the waiting orders
   * @param ignoredOwner a trader whose orders are left out
   * @return the price, or null if the side is empty
   */
  best(side: Side, ignoredOwner?: string): Price | null {
    return this.waiting[side].find((order) => order.owner !== ignoredOwner)?.limit ?? null;
  }

  levels(side: Side, depth = Number.POSITIVE_INFINITY): BookLevel[] {
    const levels: { price: Price; quantity: number }[] = [];
    for (const order of this.waiting[side]) {
      const last = levels.at(-1);
      if (last && last.price === order.limit) last.quantity += order.remaining;
      else if (levels.length >= depth) break;
      else if (order.limit !== null) levels.push({ price: order.limit, quantity: order.remaining });
    }
    return levels;
  }

  private crosses(order: Order, price: Price): boolean {
    if (order.limit === null) return true;
    return order.side === "buy" ? price <= order.limit : price >= order.limit;
  }

  private rest(order: Order, limit: Price): void {
    const own = this.waiting[order.side];
    const index = own.findIndex(({ limit: other }) =>
      other === null ? false : order.side === "buy" ? other < limit : other > limit,
    );
    if (index < 0) own.push(order);
    else own.splice(index, 0, order);
  }
}
