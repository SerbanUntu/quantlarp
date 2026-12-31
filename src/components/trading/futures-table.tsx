import type { Level } from "@/levels/level";
import { formatClock, formatPosition, formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Market } from "@/market/market";

interface Props {
  level: Level;
  market: Market;
  selected: string;
  onSelect: (symbol: string) => void;
}

const COLUMNS = "grid grid-cols-[1.4fr_1fr_1fr_1fr_1.2fr_1fr] items-center px-3 text-right";

function signed(cents: number): string {
  return `${cents < 0 ? "-" : "+"}${formatPrice(cents)}`;
}

/** Lists the commodity and its futures, with their distance from the commodity. */
export function FuturesTable({ level, market, selected, onSelect }: Props) {
  const commodity = market.instruments.find(({ kind }) => kind === "commodity");
  return (
    <div className="shrink-0 pb-1 text-xs">
      <div className={cn(COLUMNS, "border-b py-1.5 text-muted-foreground")}>
        <span className="text-left">Instrument</span>
        <span>Expires</span>
        <span>Bid</span>
        <span>Ask</span>
        <span>Above {commodity?.name.toLowerCase()}</span>
        <span>Position</span>
      </div>
      {market.instruments.map(({ symbol, contract, listing }) => {
        const venue = market.venues.find((candidate) => candidate.symbol === symbol);
        if (!venue) return null;
        const bid = market.book(venue).best("buy");
        const ask = market.book(venue).best("sell");
        const position = market.account.positionIn(symbol);
        return (
          <button
            key={symbol}
            type="button"
            aria-pressed={symbol === selected}
            className={cn(
              "figures h-8 w-full outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:bg-secondary aria-pressed:font-semibold",
              COLUMNS,
            )}
            onClick={() => onSelect(symbol)}
          >
            <span className="text-left">{symbol}</span>
            <span>{listing ? formatClock(level, listing.until) : "-"}</span>
            <span>{bid === null ? "-" : formatPrice(bid)}</span>
            <span>{ask === null ? "-" : formatPrice(ask)}</span>
            <span>
              {contract ? signed(market.middle(venue) - market.priceOf(contract.underlying)) : "-"}
            </span>
            <span className={cn(position > 0 && "text-rise-ink", position < 0 && "text-fall-ink")}>
              {formatPosition(position)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
