import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OpenOrder } from "@/market/market-view";
import type { BookLevel } from "@/market/order-book";

const ROW_HEIGHT = 22;

interface Props {
  bids: readonly BookLevel[];
  asks: readonly BookLevel[];
  own: readonly OpenOrder[];
  depth: number;
  onPick: (price: number) => void;
}

interface RowProps {
  level: BookLevel;
  side: "buy" | "sell";
  largest: number;
  isOwn: boolean;
  onPick: (price: number) => void;
}

function Row({ level: { price, quantity }, side, largest, isOwn, onPick }: RowProps) {
  const isBid = side === "buy";
  return (
    <button
      type="button"
      onClick={() => onPick(price)}
      title="Use this price"
      className="figures relative grid h-[22px] w-full grid-cols-[1fr_1fr_1.75rem] items-center px-3 text-right text-xs outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span
        aria-hidden
        className={cn("absolute inset-y-px right-10 opacity-20", isBid ? "bg-rise" : "bg-fall")}
        style={{ width: `calc((50% - 2rem) * ${quantity / largest})` }}
      />
      <span className={cn("text-left", isBid ? "text-rise-ink" : "text-fall-ink")}>
        {formatPrice(price)}
      </span>
      <span className="relative">{quantity}</span>
      <span className="text-[0.6rem] text-muted-foreground">{isOwn ? "you" : ""}</span>
    </button>
  );
}

/** Shows the waiting orders on both sides, with the best prices in the middle. */
export function OrderBookTable({ bids, asks, own, depth, onPick }: Props) {
  const shownAsks = asks.slice(0, depth);
  const shownBids = bids.slice(0, depth);
  const height = depth * ROW_HEIGHT;
  const largest = Math.max(1, ...[...shownAsks, ...shownBids].map(({ quantity }) => quantity));
  const isOwn = (price: number) => own.some((order) => order.price === price);
  const bestBid = bids[0]?.price;
  const bestAsk = asks[0]?.price;
  return (
    <div className="flex shrink-0 flex-col py-1">
      <div className="flex flex-col justify-end" style={{ height }}>
        {[...shownAsks].reverse().map((level) => (
          <Row
            key={level.price}
            level={level}
            side="sell"
            largest={largest}
            isOwn={isOwn(level.price)}
            onPick={onPick}
          />
        ))}
      </div>
      <p className="figures my-1 border-y px-3 py-1 text-xs text-muted-foreground">
        {bestBid && bestAsk ? `Gap ${formatPrice(bestAsk - bestBid)}` : "One side is empty"}
      </p>
      <div style={{ height }}>
        {shownBids.map((level) => (
          <Row
            key={level.price}
            level={level}
            side="buy"
            largest={largest}
            isOwn={isOwn(level.price)}
            onPick={onPick}
          />
        ))}
      </div>
    </div>
  );
}
