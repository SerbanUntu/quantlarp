export type InstrumentKind = "stock" | "basket" | "commodity" | "future" | "option";

export interface Instrument {
  readonly symbol: string;
  readonly name: string;
  readonly kind: InstrumentKind;
  readonly positionLimit: number;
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
