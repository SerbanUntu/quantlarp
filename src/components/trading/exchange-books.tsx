import { OrderBookTable } from "@/components/trading/order-book";
import type { Venue } from "@/domain/instrument";
import type { Market } from "@/market/market";
import type { OpenOrder } from "@/market/market-view";

const DEPTH = 5;

interface Props {
  market: Market;
  orders: readonly OpenOrder[];
  selected: Venue;
  onSelect: (venue: Venue) => void;
  onPick: (venue: Venue, price: number) => void;
}

function feeText(cents: number): string {
  return cents === 0 ? "none" : `${(cents / 100).toFixed(3)} €`;
}

/** Shows the order books of all exchanges next to each other. */
export function ExchangeBooks({ market, orders, selected, onSelect, onPick }: Props) {
  return (
    <div className="grid shrink-0 grid-cols-3 divide-x">
      {market.venues.map((venue) => {
        const exchange = market.exchanges.find(({ id }) => id === venue.exchange);
        if (!exchange) return null;
        const book = market.book(venue);
        return (
          <div key={exchange.id}>
            <button
              type="button"
              aria-pressed={venue.exchange === selected.exchange}
              className="flex w-full items-baseline justify-between border-b px-3 py-1.5 text-left text-xs outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:bg-secondary"
              onClick={() => onSelect(venue)}
            >
              <span className="font-semibold">{exchange.name}</span>
              <span className="text-muted-foreground">
                Fee per share {feeText(exchange.takerFee)}
              </span>
            </button>
            <OrderBookTable
              bids={book.levels("buy", DEPTH)}
              asks={book.levels("sell", DEPTH)}
              own={orders.filter((order) => order.venue.exchange === venue.exchange)}
              depth={DEPTH}
              onPick={(price) => onPick(venue, price)}
            />
          </div>
        );
      })}
    </div>
  );
}
