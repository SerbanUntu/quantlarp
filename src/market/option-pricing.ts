import type { OptionContract } from "@/domain/instrument";

export const DAYS_PER_YEAR = 250;

const HIGHEST_VOLATILITY = 5;

function normalBelow(value: number): number {
  const scale = 1 / (1 + 0.2316419 * Math.abs(value));
  const density = Math.exp((-value * value) / 2) / Math.sqrt(2 * Math.PI);
  const series =
    scale *
    (0.31938153 +
      scale *
        (-0.356563782 + scale * (1.781477937 + scale * (-1.821255978 + scale * 1.330274429))));
  return value >= 0 ? 1 - density * series : density * series;
}

function distanceOf({ strike }: OptionContract, price: number, deviation: number): number {
  return Math.log(price / strike) / deviation + deviation / 2;
}

/**
 * Values an option with the Black-Scholes formula, without interest.
 *
 * @param contract the option
 * @param price the price of the underlying instrument in cents
 * @param deviation the standard deviation of the return until expiry, such as `0.1`
 * @return the value in cents
 */
export function optionValue(contract: OptionContract, price: number, deviation: number): number {
  const { strike, right } = contract;
  const sign = right === "call" ? 1 : -1;
  if (deviation <= 0) return Math.max(0, sign * (price - strike));
  const first = distanceOf(contract, price, deviation);
  const second = first - deviation;
  return sign * (price * normalBelow(sign * first) - strike * normalBelow(sign * second));
}

/** Gives how much the value of an option changes when the underlying price moves by one. */
export function optionDelta(contract: OptionContract, price: number, deviation: number): number {
  const isCall = contract.right === "call";
  if (deviation <= 0) {
    const isPaid = isCall ? price > contract.strike : price < contract.strike;
    return isPaid ? (isCall ? 1 : -1) : 0;
  }
  return normalBelow(distanceOf(contract, price, deviation)) - (isCall ? 0 : 1);
}

/**
 * Finds the volatility at which the formula gives the price of an option.
 *
 * @param contract the option
 * @param optionPrice the price of the option in cents
 * @param price the price of the underlying instrument in cents
 * @param years the time until expiry in years
 * @return the yearly volatility, such as `0.3`, or null if no volatility fits
 */
export function impliedVolatility(
  contract: OptionContract,
  optionPrice: number,
  price: number,
  years: number,
): number | null {
  if (years <= 0) return null;
  const valueAt = (volatility: number) =>
    optionValue(contract, price, volatility * Math.sqrt(years));
  if (optionPrice <= valueAt(0) + 0.5 || optionPrice >= valueAt(HIGHEST_VOLATILITY)) return null;
  let low = 0;
  let high = HIGHEST_VOLATILITY;
  for (let step = 0; step < 40; step++) {
    const middle = (low + high) / 2;
    if (valueAt(middle) < optionPrice) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}
