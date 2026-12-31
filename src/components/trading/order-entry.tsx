"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Instrument, Venue } from "@/domain/instrument";
import type { Side } from "@/domain/order";
import type { PlayerAction } from "@/market/market-view";

const PRESETS = [10, 25, 50, 100] as const;

interface Props {
  venue: Venue;
  instrument: Instrument;
  exchangeName: string | null;
  position: number;
  limitPrice: string;
  onLimitPriceChange: (price: string) => void;
  kind: "market" | "limit";
  onKindChange: (kind: "market" | "limit") => void;
  isDisabled: boolean;
  onSend: (action: PlayerAction) => void;
}

function readCents(text: string): number | null {
  const value = Number(text.replace(",", "."));
  return text.trim() !== "" && Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
}

/** The form for buying and selling through manual trading, with keyboard shortcuts. */
export function OrderEntry(props: Props) {
  const { venue, instrument, exchangeName, position, limitPrice, kind, isDisabled, onSend } = props;
  const [size, setSize] = useState("25");
  const quantity = Number(size);
  const isSizeValid = Number.isInteger(quantity) && quantity > 0;
  const limit = kind === "limit" ? readCents(limitPrice) : null;
  const isReady = !isDisabled && isSizeValid && (kind === "market" || limit !== null);

  const place = (side: Side) => {
    if (isReady) onSend({ kind: "place", venue, side, limit, quantity });
  };
  const close = () => {
    if (isDisabled) return;
    onSend({ kind: "cancel-all" });
    if (position === 0) return;
    const side = position > 0 ? "sell" : "buy";
    onSend({ kind: "place", venue, side, limit: null, quantity: Math.abs(position) });
  };

  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const isTyping = event.target instanceof HTMLInputElement;
      if (isTyping || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "b") place("buy");
      if (event.key === "s") place("sell");
      if (event.key === "c") close();
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  });

  return (
    <div className="flex shrink-0 flex-col gap-3 p-3">
      <p className="text-sm">
        <span className="block font-semibold">{instrument.name}</span>
        {exchangeName && <span className="text-muted-foreground">on {exchangeName}</span>}
      </p>
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={0}
        aria-label="Order type"
        className="w-full"
        value={kind}
        onValueChange={(next) => next && props.onKindChange(next as "market" | "limit")}
      >
        <ToggleGroupItem value="market" className="flex-1">
          Market
        </ToggleGroupItem>
        <ToggleGroupItem value="limit" className="flex-1">
          Limit
        </ToggleGroupItem>
      </ToggleGroup>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="size">{instrument.kind === "stock" ? "Shares" : "Quantity"}</Label>
          <Input
            id="size"
            className="figures"
            inputMode="numeric"
            value={size}
            aria-invalid={!isSizeValid}
            onChange={({ target }) => setSize(target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="limit-price">Price in €</Label>
          <Input
            id="limit-price"
            className="figures"
            inputMode="decimal"
            placeholder={kind === "market" ? "Best" : "0.00"}
            disabled={kind === "market"}
            value={kind === "market" ? "" : limitPrice}
            onChange={({ target }) => props.onLimitPriceChange(target.value)}
          />
        </div>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {PRESETS.map((preset) => (
          <Button
            key={preset}
            variant="secondary"
            size="sm"
            className="figures"
            onClick={() => setSize(String(preset))}
          >
            {preset}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          size="lg"
          disabled={!isReady}
          className="bg-rise-ink text-white hover:bg-rise-ink/85 dark:text-black"
          onClick={() => place("buy")}
        >
          Buy <kbd className="font-mono text-xs opacity-75">B</kbd>
        </Button>
        <Button
          size="lg"
          disabled={!isReady}
          className="bg-fall-ink text-white hover:bg-fall-ink/85 dark:text-black"
          onClick={() => place("sell")}
        >
          Sell <kbd className="font-mono text-xs opacity-75">S</kbd>
        </Button>
      </div>
      <Button variant="outline" disabled={isDisabled} onClick={close}>
        Close position <kbd className="font-mono text-xs opacity-75">C</kbd>
      </Button>
    </div>
  );
}
