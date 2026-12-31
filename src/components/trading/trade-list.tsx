import type { Trade } from "@/domain/order";
import type { Level } from "@/levels/level";
import { formatClock, formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

const SHOWN = 60;

interface Props {
  level: Level;
  tape: readonly Trade[];
}

/** Lists the latest trades of everybody, newest first. */
export function TradeList({ level, tape }: Props) {
  const first = Math.max(0, tape.length - SHOWN);
  const shown = tape.slice(first).map((trade, index) => ({ trade, id: first + index }));
  return (
    <ol className="figures min-h-0 flex-1 overflow-y-auto py-1 text-xs">
      {shown.reverse().map(({ trade: { tick, price, quantity, takerSide }, id }) => (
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
