import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatAmount, formatPosition, formatPrice, formatProfit } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Market } from "@/market/market";
import type { PlayerAction } from "@/market/market-view";
import { exposureOf, type OptionQuote } from "@/market/option-quotes";

const MOST_LISTED = 4;

interface Props {
  market: Market;
  lossLimit: number;
  options: readonly OptionQuote[];
  onSend: (action: PlayerAction) => void;
}

function LimitBar({ used }: { used: number }) {
  return (
    <span className="relative block h-1 bg-secondary">
      <span
        className={cn("absolute inset-y-0", used < 0 ? "right-1/2 bg-fall" : "left-1/2 bg-rise")}
        style={{ width: `${Math.min(1, Math.abs(used)) * 50}%` }}
      />
      <span className="absolute inset-y-0 left-1/2 w-px bg-foreground" />
    </span>
  );
}

/** Shows the profit, the positions, the waiting orders and the last rejected order. */
export function AccountPanel({ market, lossLimit, options, onSend }: Props) {
  const profit = market.profit();
  const orders = market.openOrders();
  const rejection = market.rejections.at(-1);
  const { instruments, exchanges } = market;
  const listed =
    instruments.length <= MOST_LISTED
      ? instruments
      : instruments.filter(({ symbol }) => market.account.positionIn(symbol) !== 0);
  const isRecent = rejection !== undefined && market.tick - rejection.tick < 8;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-t p-3 text-sm">
      <div>
        <p className="text-xs text-muted-foreground">Profit</p>
        <p
          className={cn(
            "figures text-2xl font-medium",
            profit > 0 && "text-rise-ink",
            profit < 0 && "text-fall-ink",
          )}
        >
          {formatProfit(profit)}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          The level fails at {formatAmount(-lossLimit)}
        </p>
      </div>
      {options.length > 0 && (
        <p className="flex justify-between">
          <span>Exposure in shares</span>
          <span className="figures">{formatPosition(Math.round(exposureOf(market, options)))}</span>
        </p>
      )}
      {listed.length === 0 && <p className="text-muted-foreground">No positions</p>}
      {listed.map(({ symbol, positionLimit }) => {
        const position = market.account.positionIn(symbol);
        return (
          <div key={symbol} className="flex flex-col gap-1.5">
            <p className="flex justify-between">
              <span>{symbol}</span>
              <span className="figures">
                {formatPosition(position)}
                <span className="text-muted-foreground"> of {positionLimit}</span>
              </span>
            </p>
            <LimitBar used={position / positionLimit} />
          </div>
        );
      })}
      {isRecent && (
        <p role="alert" className="text-xs text-destructive">
          {rejection.reason}
        </p>
      )}
      {orders.length > 0 && (
        <ul className="flex flex-col gap-1">
          {orders.map(({ id, venue, side, price, quantity }) => (
            <li key={id} className="flex items-center justify-between gap-2 text-xs">
              <span className="figures">
                <span className={side === "buy" ? "text-rise-ink" : "text-fall-ink"}>
                  {side === "buy" ? "Buy" : "Sell"}
                </span>{" "}
                {quantity} at {formatPrice(price)}
                {instruments.length > 1 && `, ${venue.symbol}`}
                {exchanges.length > 1 &&
                  `, ${exchanges.find((exchange) => exchange.id === venue.exchange)?.name}`}
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Cancel order"
                onClick={() => onSend({ kind: "cancel", id })}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
