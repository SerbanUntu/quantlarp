"use client";

import { PauseIcon, PlayIcon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { PriceChart } from "@/components/charts/price-chart";
import { Panel } from "@/components/layout/panel";
import { AccountPanel } from "@/components/trading/account-panel";
import { Briefing } from "@/components/trading/briefing";
import { Debrief } from "@/components/trading/debrief";
import { ExchangeBooks } from "@/components/trading/exchange-books";
import { FuturesTable } from "@/components/trading/futures-table";
import { NewsFeed } from "@/components/trading/news-feed";
import { OptionsTable } from "@/components/trading/options-table";
import { OrderBookTable } from "@/components/trading/order-book";
import { OrderEntry } from "@/components/trading/order-entry";
import { TradeList } from "@/components/trading/trade-list";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type Venue, venueKey } from "@/domain/instrument";
import type { Level } from "@/levels/level";
import { formatCandleLength, formatClock } from "@/lib/format";
import { ManualGame, SPEEDS, type Speed } from "@/lib/manual-game";
import { quoteOptions } from "@/market/option-quotes";
import { progressStore } from "@/progress/progress-store";

function TimeBar({ game }: { game: ManualGame }) {
  const { level, session, isPaused, speed } = game;
  const tick = Math.min(session.market.tick, level.ticks);
  return (
    <div className="flex h-12 shrink-0 items-center gap-5 bg-card px-4">
      <h1 className="font-semibold">
        <span className="figures mr-2 font-normal text-muted-foreground">{level.number}</span>
        {level.title}
      </h1>
      <div className="flex flex-1 items-center gap-3">
        <span className="figures text-lg">{formatClock(level, tick)}</span>
        <progress
          aria-label="Time passed"
          className="h-1 flex-1 appearance-none [&::-moz-progress-bar]:bg-foreground [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-foreground"
          max={level.ticks}
          value={tick}
        />
        <span className="figures text-sm text-muted-foreground">
          {formatClock(level, level.ticks)}
        </span>
      </div>
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={0}
        aria-label="Speed"
        value={String(speed)}
        onValueChange={(next) => next && game.setSpeed(Number(next) as Speed)}
      >
        {SPEEDS.map((option) => (
          <ToggleGroupItem key={option} value={String(option)} className="figures">
            {option}x
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button variant="outline" className="w-24" onClick={() => game.setPaused(!isPaused)}>
        {isPaused ? <PlayIcon /> : <PauseIcon />}
        {isPaused ? "Resume" : "Pause"}
      </Button>
    </div>
  );
}

function Desk({ game }: { game: ManualGame }) {
  const version = useSyncExternalStore(game.subscribe, game.readVersion, game.readVersion);
  const [kind, setKind] = useState<"market" | "limit">("market");
  const [limitPrice, setLimitPrice] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const { level, session, isPaused } = game;
  const { market } = session;
  const { venues, instruments, exchanges } = market;
  const venue = venues.find((candidate) => venueKey(candidate) === chosen) ?? venues[0];
  const instrument = instruments.find(({ symbol }) => symbol === venue?.symbol);
  if (!venue || !instrument) return null;

  const has = (panel: Level["panels"][number]) => level.panels.includes(panel);
  const key = venueKey(venue);
  const book = market.book(venue);
  const orders = market.openOrders();
  const ownOrders = orders.filter((order) => venueKey(order.venue) === key);
  const options = has("options") ? quoteOptions(market, level.secondsPerTick) : [];
  const isAlone = venues.length === 1;
  const depth = isAlone ? 10 : 5;
  const exchangeName =
    exchanges.length > 1 ? (exchanges.find(({ id }) => id === venue.exchange)?.name ?? null) : null;
  const choose = (next: Venue) => {
    if (venueKey(next) === key) return;
    setChosen(venueKey(next));
    setLimitPrice("");
  };
  const chooseSymbol = (symbol: string) => {
    const next = venues.find((candidate) => candidate.symbol === symbol);
    if (next) choose(next);
  };
  const pickPrice = (price: number) => {
    setKind("limit");
    setLimitPrice((price / 100).toFixed(2));
  };

  return (
    <div className="flex h-[calc(100vh-3rem)] min-h-[720px] flex-col gap-px bg-border">
      <TimeBar game={game} />
      {isPaused ? (
        <div className="flex-1 overflow-y-auto bg-background">
          <div className="mx-auto max-w-2xl px-6 py-12">
            <h2 className="mb-4 text-2xl font-semibold">Paused</h2>
            <Briefing level={level}>
              <Button className="self-start" onClick={() => game.setPaused(false)}>
                Resume trading
              </Button>
            </Briefing>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_17rem_17rem] gap-px">
          <div className="flex min-h-0 min-w-0 flex-col gap-px">
            <Panel
              title={`${instrument.symbol}, ${instrument.name}${exchangeName ? ` on ${exchangeName}` : ""}`}
              className="min-h-48 flex-[3]"
              aside={
                <span className="text-xs text-muted-foreground">{formatCandleLength(level)}</span>
              }
            >
              <PriceChart
                key={key}
                level={level}
                candles={game.candlesOf(venue)}
                trades={market.account.trades.filter((trade) => venueKey(trade) === key)}
                news={market.news}
                openOrders={ownOrders}
                version={version}
              />
            </Panel>
            {has("futures") && (
              <Panel title="Futures" className="shrink-0">
                <FuturesTable
                  level={level}
                  market={market}
                  selected={venue.symbol}
                  onSelect={chooseSymbol}
                />
              </Panel>
            )}
            {has("options") && (
              <Panel
                title={`Options that expire on ${formatClock(level, options[0]?.instrument.listing?.until ?? 0)}`}
                className="shrink-0"
              >
                <OptionsTable
                  market={market}
                  quotes={options}
                  selected={venue.symbol}
                  onSelect={chooseSymbol}
                />
              </Panel>
            )}
            {has("exchanges") && (
              <Panel title="Order books" className="shrink-0">
                <ExchangeBooks
                  market={market}
                  orders={orders}
                  selected={venue}
                  onSelect={choose}
                  onPick={(next, price) => {
                    choose(next);
                    pickPrice(price);
                  }}
                />
              </Panel>
            )}
          </div>
          <div className="flex min-h-0 flex-col gap-px">
            {has("book") && (
              <Panel
                title={isAlone ? "Order book" : `Order book of ${venue.symbol}`}
                className="shrink-0"
              >
                <OrderBookTable
                  bids={book.levels("buy", depth)}
                  asks={book.levels("sell", depth)}
                  own={ownOrders}
                  depth={depth}
                  onPick={pickPrice}
                />
              </Panel>
            )}
            {has("trades") && (
              <Panel
                title={
                  isAlone
                    ? "Recent trades"
                    : `Trades ${exchangeName ? `on ${exchangeName}` : `of ${venue.symbol}`}`
                }
                className="flex-1"
              >
                <TradeList level={level} tape={market.tape} venue={venue} />
              </Panel>
            )}
            {has("news") && (
              <Panel title="News" className="flex-1">
                <NewsFeed level={level} news={market.news} />
              </Panel>
            )}
          </div>
          <Panel title="Your orders">
            <OrderEntry
              venue={venue}
              instrument={instrument}
              exchangeName={exchangeName}
              position={market.account.positionIn(venue.symbol)}
              kind={kind}
              onKindChange={setKind}
              limitPrice={limitPrice}
              onLimitPriceChange={setLimitPrice}
              isDisabled={isPaused || session.isOver}
              onSend={(action) => game.send(action)}
            />
            <AccountPanel
              market={market}
              lossLimit={level.goals.maximumLoss}
              options={options}
              onSend={(action) => game.send(action)}
            />
          </Panel>
        </div>
      )}
    </div>
  );
}

function RunningGame({ game, onRetry }: { game: ManualGame; onRetry: () => void }) {
  const result = useSyncExternalStore(
    game.subscribe,
    () => game.result,
    () => null,
  );
  useEffect(() => {
    game.start();
    return () => game.stop();
  }, [game]);
  useEffect(() => {
    if (result) progressStore.raiseStars(game.level.number, result.stars);
  }, [game, result]);

  if (!result) return <Desk game={game} />;
  return (
    <Debrief
      level={game.level}
      stars={result.stars}
      share={result.share}
      shown={result}
      onRetry={onRetry}
      retryLabel="Play again"
    />
  );
}

/** A level that is traded through manual trading, from the briefing to the debrief. */
export function ManualLevel({ level }: { level: Level }) {
  const [game, setGame] = useState<ManualGame | null>(null);
  const open = () => setGame(new ManualGame(level, crypto.randomUUID()));
  if (game) return <RunningGame key={game.session.seed} game={game} onRetry={open} />;
  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-14">
      <h1 className="mb-6 text-4xl font-semibold tracking-tight">
        <span className="figures mr-4 font-normal text-muted-foreground">{level.number}</span>
        {level.title}
      </h1>
      <Briefing level={level}>
        <Button size="lg" className="self-start" onClick={open}>
          Open the market
        </Button>
      </Briefing>
    </div>
  );
}
