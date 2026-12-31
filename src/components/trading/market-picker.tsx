import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  market: number;
  markets: number;
  onChange: (market: number) => void;
}

/** Shows the chosen practise market, with arrows to go to the one before or after it. */
export function MarketPicker({ market, markets, onChange }: Props) {
  return (
    <fieldset className="flex items-center gap-1" aria-label="Practise market">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Previous market"
        disabled={market <= 1}
        onClick={() => onChange(market - 1)}
      >
        <ArrowLeftIcon />
      </Button>
      <output className="w-36 text-center text-sm tabular-nums">Practise market {market}</output>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Next market"
        disabled={market >= markets}
        onClick={() => onChange(market + 1)}
      >
        <ArrowRightIcon />
      </Button>
    </fieldset>
  );
}
