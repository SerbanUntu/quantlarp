import { type Venue, venueKey } from "@/domain/instrument";
import type { Trade } from "@/domain/order";
import type { Level } from "@/levels/level";
import { formatClock, formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

const SHOWN = 60;

interface Props {
  level: Level;
  tape: readonly Trade[];
  venue: Venue;
}

function latestOn(tape: readonly Trade[], venue: Venue): { trade: Trade; id: number }[] {
  const key = venueKey(venue);
  const found: { trade: Trade; id: number }[] = [];
  for (let id = tape.length - 1; id >= 0 && found.length < SHOWN; id--) {
    const trade = tape[id];
    if (trade && venueKey(trade.venue) === key) found.push({ trade, id });
  }
  return found;
}

/** Lists the latest trades of everybody on one market, newest first. */
export function TradeList({ level, tape, venue }: Props) {
  return (
    <ol className="figures min-h-0 flex-1 overflow-y-auto py-1 text-xs">
      {latestOn(tape, venue).map(({ trade: { tick, price, quantity, takerSide }, id }) => (
        <li key={id} className="grid grid-cols-[1fr_1fr_3rem] px-3 py-0.5">
          <span className="text-muted-foreground">{formatClock(level, tick)}</span>
          <span className={cn(takerSide === "buy" ? "text-rise-ink" : "text-fall-ink")}>
            {formatPrice(price)}
          </span>
          <span className="text-right">{quantity}</span>
        </li>
      ))}
    </ol>
  );
}
