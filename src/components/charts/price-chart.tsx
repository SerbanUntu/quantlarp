"use client";

import {
  CandlestickSeries,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  LineStyle,
  type SeriesMarker,
  type Time,
} from "lightweight-charts";
import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import { chartOptions, chartTime, themeColour } from "@/components/charts/chart-theme";
import type { NewsItem } from "@/domain/order";
import { signOf } from "@/domain/order";
import type { Level } from "@/levels/level";
import { formatPrice } from "@/lib/format";
import type { OwnTrade } from "@/market/account";
import type { Candle } from "@/market/candles";
import type { OpenOrder } from "@/market/market-view";

interface Props {
  level: Level;
  candles: readonly Candle[];
  trades: readonly OwnTrade[];
  news?: readonly NewsItem[];
  openOrders?: readonly OpenOrder[];
  showAll?: boolean;
  version: number;
}

interface Parts {
  chart: IChartApi;
  prices: ISeriesApi<"Candlestick">;
  volume: ISeriesApi<"Histogram">;
  markers: ISeriesMarkersPluginApi<Time>;
  lines: IPriceLine[];
}

function buildMarkers({ level, trades, news = [], candles }: Props): SeriesMarker<Time>[] {
  const candleOf = (tick: number) => Math.floor(tick / level.candleTicks) * level.candleTicks;
  const known = new Set(candles.map(({ tick }) => tick));
  const bought = new Map<number, number>();
  for (const { tick, side, quantity } of trades) {
    const candle = candleOf(tick);
    bought.set(candle, (bought.get(candle) ?? 0) + signOf(side) * quantity);
  }
  const own = [...bought]
    .filter(([tick, quantity]) => quantity !== 0 && known.has(tick))
    .map(([tick, quantity]): SeriesMarker<Time> => {
      const isBuy = quantity > 0;
      return {
        time: chartTime(level, tick),
        position: isBuy ? "belowBar" : "aboveBar",
        shape: isBuy ? "arrowUp" : "arrowDown",
        color: themeColour(isBuy ? "rise" : "fall"),
      };
    });
  const headlines = news
    .filter(({ tick }) => known.has(candleOf(tick)))
    .map(
      ({ tick }, index): SeriesMarker<Time> => ({
        time: chartTime(level, candleOf(tick)),
        position: "aboveBar",
        shape: "circle",
        color: themeColour("line"),
        text: String(index + 1),
      }),
    );
  return [...own, ...headlines].sort((a, b) => Number(a.time) - Number(b.time));
}

/** Draws candles with volume, the player's trades, headlines and waiting orders. */
export function PriceChart(props: Props) {
  const { level, candles, openOrders, showAll = false, version } = props;
  const box = useRef<HTMLDivElement>(null);
  const parts = useRef<Parts | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const isPlaced = useRef(false);
  const { resolvedTheme } = useTheme();

  // biome-ignore lint/correctness/useExhaustiveDependencies: the theme decides the colours
  useEffect(() => {
    if (!box.current) return;
    const chart = createChart(box.current, chartOptions(level));
    const colours = { up: themeColour("rise"), down: themeColour("fall") };
    const prices = chart.addSeries(CandlestickSeries, {
      upColor: colours.up,
      downColor: colours.down,
      wickUpColor: colours.up,
      wickDownColor: colours.down,
      borderVisible: false,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    prices.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } });
    const volume = chart.addSeries(HistogramSeries, {
      color: themeColour("input"),
      priceScaleId: "volume",
      priceFormat: { type: "volume" },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    parts.current = { chart, prices, volume, markers: createSeriesMarkers(prices, []), lines: [] };
    chart.timeScale().applyOptions({ shiftVisibleRangeOnNewBar: false });
    isPlaced.current = false;
    return () => {
      parts.current = null;
      chart.remove();
    };
  }, [resolvedTheme]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the version tells when data changed
  useEffect(() => {
    if (!parts.current) return;
    const { prices, volume, markers, lines, chart } = parts.current;
    prices.setData(
      candles.map(({ tick, open, high, low, close }) => ({
        time: chartTime(level, tick),
        open: open / 100,
        high: high / 100,
        low: low / 100,
        close: close / 100,
      })),
    );
    volume.setData(
      candles.map(({ tick, volume: value }) => ({ time: chartTime(level, tick), value })),
    );
    markers.setMarkers(buildMarkers(latest.current));
    for (const line of lines.splice(0)) prices.removePriceLine(line);
    for (const { side, price, quantity } of openOrders ?? []) {
      lines.push(
        prices.createPriceLine({
          price: price / 100,
          color: themeColour(side === "buy" ? "rise" : "fall"),
          lineStyle: LineStyle.Dashed,
          lineWidth: 1,
          title: `${side} ${quantity}`,
        }),
      );
    }
    if (showAll) chart.timeScale().fitContent();
    else if (!isPlaced.current) {
      const history = candles.filter(({ tick }) => tick < 0).length;
      const session = Math.ceil(level.ticks / level.candleTicks);
      chart.timeScale().setVisibleLogicalRange({ from: 0, to: history + session });
      isPlaced.current = true;
    }
  }, [version, resolvedTheme, showAll]);

  const last = candles.at(-1);
  return (
    <div className="relative min-h-0 flex-1">
      <div ref={box} className="absolute inset-0" />
      <p className="sr-only">Last price {last ? formatPrice(last.close) : "unknown"} euros</p>
    </div>
  );
}
