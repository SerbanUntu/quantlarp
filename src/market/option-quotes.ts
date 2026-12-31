import type { Instrument, OptionContract } from "@/domain/instrument";
import type { Market } from "@/market/market";
import { DAYS_PER_YEAR, impliedVolatility, optionDelta } from "@/market/option-pricing";

const SECONDS_PER_DAY = 86_400;

export interface OptionQuote {
  readonly instrument: Instrument;
  readonly contract: OptionContract;
  readonly bid: number | null;
  readonly ask: number | null;
  readonly volatility: number | null;
  readonly delta: number;
  readonly position: number;
}

/**
 * Describes every option that trades at this moment.
 *
 * @param market the market with the options and their underlying instrument
 * @param secondsPerTick how much market time one tick covers
 * @return the quotes, in the order in which the options are listed
 */
export function quoteOptions(market: Market, secondsPerTick: number): OptionQuote[] {
  return market.instruments.flatMap((instrument) => {
    const { contract, listing, symbol } = instrument;
    const venue = market.venues.find((candidate) => candidate.symbol === symbol);
    if (contract?.kind !== "option" || !listing || !venue) return [];
    const price = market.priceOf(contract.underlying);
    const days = ((listing.until - market.tick) * secondsPerTick) / SECONDS_PER_DAY;
    const years = days / DAYS_PER_YEAR;
    const volatility = impliedVolatility(contract, market.middle(venue), price, years);
    const quote: OptionQuote = {
      instrument,
      contract,
      bid: market.book(venue).best("buy"),
      ask: market.book(venue).best("sell"),
      volatility,
      delta: optionDelta(contract, price, (volatility ?? 0) * Math.sqrt(years)),
      position: market.account.positionIn(symbol),
    };
    return [quote];
  });
}

/** Gives how many shares of the underlying instrument the whole position behaves like. */
export function exposureOf(market: Market, quotes: readonly OptionQuote[]): number {
  const underlying = quotes[0]?.contract.underlying;
  const shares = underlying === undefined ? 0 : market.account.positionIn(underlying);
  return quotes.reduce((sum, { delta, position }) => sum + delta * position, shares);
}
