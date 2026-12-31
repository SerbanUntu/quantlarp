export type InstrumentKind = "stock" | "basket" | "commodity" | "future" | "option";

export type OptionRight = "call" | "put";

export interface FutureContract {
  readonly kind: "future";
  readonly underlying: string;
}

export interface OptionContract {
  readonly kind: "option";
  readonly underlying: string;
  readonly right: OptionRight;
  readonly strike: number;
}

export type Contract = FutureContract | OptionContract;

/** The first tick on which an instrument trades and the tick on which it expires. */
export interface Listing {
  readonly from: number;
  readonly until: number;
}

export interface Instrument {
  readonly symbol: string;
  readonly name: string;
  readonly kind: InstrumentKind;
  readonly positionLimit: number;
  readonly contract?: Contract;
  readonly listing?: Listing;
}

export interface Exchange {
  readonly id: string;
  readonly name: string;
  readonly takerFee: number;
  readonly makerFee: number;
  readonly delayTicks: number;
}

export interface Venue {
  readonly exchange: string;
  readonly symbol: string;
}

/** Gives the text that identifies one instrument on one exchange. */
export function venueKey({ exchange, symbol }: Venue): string {
  return `${exchange}:${symbol}`;
}

/**
 * Gives the cash that one unit of a contract pays when it expires.
 *
 * @param contract the future or option
 * @param price the price of the underlying instrument in cents
 * @return the cash in cents
 */
export function payoffOf(contract: Contract, price: number): number {
  if (contract.kind === "future") return price;
  const gain = contract.right === "call" ? price - contract.strike : contract.strike - price;
  return Math.max(0, gain);
}
