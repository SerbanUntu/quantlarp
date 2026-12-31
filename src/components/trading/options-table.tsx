import type { Venue } from "@/domain/instrument";
import { formatPosition, formatPrice, formatVolatility } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Market } from "@/market/market";
import type { OptionQuote } from "@/market/option-quotes";

interface Props {
  market: Market;
  quotes: readonly OptionQuote[];
  selected: string;
  onSelect: (symbol: string) => void;
}

const CALL_COLUMNS = ["Position", "Delta", "Volatility", "Bid", "Ask"] as const;
const PUT_COLUMNS = ["Bid", "Ask", "Volatility", "Delta", "Position"] as const;
const HALF = "grid grid-cols-5 items-center px-2 text-right";
const ROW = "grid grid-cols-[1fr_4.5rem_1fr]";
const PRESSABLE =
  "outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:bg-secondary aria-pressed:font-semibold";

function textsOf({ bid, ask, volatility, delta, position }: OptionQuote) {
  return {
    Bid: bid === null ? "-" : formatPrice(bid),
    Ask: ask === null ? "-" : formatPrice(ask),
    Volatility: volatility === null ? "-" : formatVolatility(volatility),
    Delta: delta.toFixed(2),
    Position: position === 0 ? "" : formatPosition(position),
  };
}

interface HalfProps {
  quote: OptionQuote | undefined;
  columns: typeof CALL_COLUMNS | typeof PUT_COLUMNS;
  isSelected: boolean;
  onSelect: (symbol: string) => void;
}

function Half({ quote, columns, isSelected, onSelect }: HalfProps) {
  if (!quote) return <span />;
  const { instrument, position } = quote;
  const texts = textsOf(quote);
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={`Choose the ${instrument.name}`}
      className={cn("figures h-7 text-xs", HALF, PRESSABLE)}
      onClick={() => onSelect(instrument.symbol)}
    >
      {columns.map((column) => (
        <span
          key={column}
          className={cn(
            column === "Delta" && "text-muted-foreground",
            column === "Position" && position > 0 && "text-rise-ink",
            column === "Position" && position < 0 && "text-fall-ink",
          )}
        >
          {texts[column]}
        </span>
      ))}
    </button>
  );
}

function Heads({ columns }: Pick<HalfProps, "columns">) {
  return (
    <span className={HALF}>
      {columns.map((column) => (
        <span key={column}>{column}</span>
      ))}
    </span>
  );
}

/** Lists calls on the left and puts on the right, with one row for each strike. */
export function OptionsTable({ market, quotes, selected, onSelect }: Props) {
  const strikes = [...new Set(quotes.map(({ contract }) => contract.strike))].sort((a, b) => a - b);
  const underlying = quotes[0]?.contract.underlying ?? "";
  const stock = market.venues.find(({ symbol }: Venue) => symbol === underlying);
  const find = (strike: number, right: "call" | "put") =>
    quotes.find(({ contract }) => contract.strike === strike && contract.right === right);
  return (
    <div className="shrink-0 pb-1 text-xs">
      {stock && (
        <button
          type="button"
          aria-pressed={selected === underlying}
          className={cn("flex h-8 w-full items-center gap-4 border-b px-3", PRESSABLE)}
          onClick={() => onSelect(underlying)}
        >
          <span>{underlying} stock</span>
          <span className="figures">{formatPrice(market.middle(stock))}</span>
          <span className="figures ml-auto">
            {formatPosition(market.account.positionIn(underlying))}
          </span>
        </button>
      )}
      <div className={cn(ROW, "pt-1.5 font-semibold")}>
        <span className="text-center">Calls</span>
        <span />
        <span className="text-center">Puts</span>
      </div>
      <div className={cn(ROW, "border-b py-1 text-muted-foreground")}>
        <Heads columns={CALL_COLUMNS} />
        <span className="text-center">Strike</span>
        <Heads columns={PUT_COLUMNS} />
      </div>
      {strikes.map((strike) => {
        const call = find(strike, "call");
        const put = find(strike, "put");
        return (
          <div key={strike} className={ROW}>
            <Half
              quote={call}
              columns={CALL_COLUMNS}
              isSelected={call?.instrument.symbol === selected}
              onSelect={onSelect}
            />
            <span className="figures flex items-center justify-center border-x text-xs font-semibold">
              {strike / 100}
            </span>
            <Half
              quote={put}
              columns={PUT_COLUMNS}
              isSelected={put?.instrument.symbol === selected}
              onSelect={onSelect}
            />
          </div>
        );
      })}
    </div>
  );
}
