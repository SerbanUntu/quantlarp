import type { Trade } from "@/domain/order";
import { signOf } from "@/domain/order";

export interface OwnTrade {
  readonly tick: number;
  readonly symbol: string;
  readonly exchange: string;
  readonly side: "buy" | "sell";
  readonly price: number;
  readonly quantity: number;
  readonly fee: number;
  readonly wasTaker: boolean;
}

export interface ProfitParts {
  readonly spread: number;
  readonly priceMoves: number;
  readonly fees: number;
}

/** The player's cash, positions and trades, in cents. */
export class Account {
  private readonly held = new Map<string, number>();
  private readonly done: OwnTrade[] = [];
  private money = 0;
  private feesPaid = 0;
  private spreadEarned = 0;

  get cash(): number {
    return this.money;
  }

  get trades(): readonly OwnTrade[] {
    return this.done;
  }

  positionIn(symbol: string): number {
    return this.held.get(symbol) ?? 0;
  }

  /**
   * Records one trade of the player.
   *
   * @param trade the trade
   * @param wasTaker whether the player's order arrived last
   * @param feePerUnit the fee in cents for each unit
   * @param middle the middle price just before the trade
   */
  record(trade: Trade, wasTaker: boolean, feePerUnit: number, middle: number): void {
    const side =
      trade.takerSide === "buy" ? (wasTaker ? "buy" : "sell") : wasTaker ? "sell" : "buy";
    const { tick, price, quantity, venue } = trade;
    const signed = signOf(side) * quantity;
    const fee = feePerUnit * quantity;
    this.held.set(venue.symbol, this.positionIn(venue.symbol) + signed);
    this.money -= signed * price + fee;
    this.feesPaid += fee;
    this.spreadEarned += signed * (middle - price);
    const { symbol, exchange } = venue;
    this.done.push({ tick, symbol, exchange, side, price, quantity, fee, wasTaker });
  }

  /**
   * Starts the account with a position that was agreed before the session.
   *
   * @param symbol the instrument
   * @param quantity the number of units, negative for units that are owed
   * @param price the agreed price in cents
   * @param middle the middle price at the start of the session
   */
  open(symbol: string, quantity: number, price: number, middle: number): void {
    this.held.set(symbol, this.positionIn(symbol) + quantity);
    this.money -= quantity * price;
    this.spreadEarned += quantity * (middle - price);
  }

  /** Swaps a whole position for cash, at a price in cents for each unit. */
  settle(symbol: string, price: number): void {
    this.money += this.positionIn(symbol) * price;
    this.held.delete(symbol);
  }

  /** Takes an amount in cents off the account as a fee. */
  charge(cents: number): void {
    this.money -= cents;
    this.feesPaid += cents;
  }

  /**
   * Values the account.
   *
   * @param priceOf gives the current price of an instrument in cents
   * @return the profit in cents
   */
  profit(priceOf: (symbol: string) => number): number {
    let total = this.money;
    for (const [symbol, quantity] of this.held) total += quantity * priceOf(symbol);
    return total;
  }

  profitParts(profit: number): ProfitParts {
    return {
      spread: this.spreadEarned,
      priceMoves: profit - this.spreadEarned + this.feesPaid,
      fees: -this.feesPaid,
    };
  }
}
