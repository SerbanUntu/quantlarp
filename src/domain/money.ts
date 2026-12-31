declare const priceBrand: unique symbol;
declare const quantityBrand: unique symbol;

export type Price = number & { readonly [priceBrand]: true };
export type Quantity = number & { readonly [quantityBrand]: true };

/**
 * Builds a price from a whole, positive number of cents.
 *
 * @param cents the price in cents
 * @return the price
 * @throws if the number is not whole or not positive
 */
export function toPrice(cents: number): Price {
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new Error("A price must be a positive number of cents");
  }
  return cents as Price;
}

/**
 * Builds a quantity from a whole, positive number of units.
 *
 * @param units the number of units
 * @return the quantity
 * @throws if the number is not whole or not positive
 */
export function toQuantity(units: number): Quantity {
  if (!Number.isSafeInteger(units) || units <= 0) {
    throw new Error("A quantity must be a positive whole number");
  }
  return units as Quantity;
}

/** Rounds a number of cents to the nearest valid price. */
export function nearestPrice(cents: number): Price {
  return toPrice(Math.max(1, Math.round(cents)));
}
