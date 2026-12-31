import {
  ColorType,
  type DeepPartial,
  type TimeChartOptions,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Level } from "@/levels/level";
import { formatSeconds, secondsAt } from "@/lib/format";

const DAY = Date.UTC(2000, 0, 3) / 1000;

/** Gives the chart time of a tick. */
export function chartTime(level: Level, tick: number): UTCTimestamp {
  return (DAY + secondsAt(level, tick)) as UTCTimestamp;
}

/** Reads a colour of the current theme. */
export function themeColour(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
}

function clockOf(time: unknown): string {
  return typeof time === "number" ? formatSeconds(time - DAY) : "";
}

/** Gives the chart options that follow the current theme. */
export function chartOptions(): DeepPartial<TimeChartOptions> {
  const border = themeColour("border");
  return {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: themeColour("card") },
      textColor: themeColour("muted-foreground"),
      fontFamily: getComputedStyle(document.body).fontFamily,
      fontSize: 11,
    },
    grid: { vertLines: { visible: false }, horzLines: { color: border } },
    rightPriceScale: { borderColor: border },
    timeScale: {
      borderColor: border,
      timeVisible: true,
      secondsVisible: false,
      minBarSpacing: 0.01,
      tickMarkFormatter: clockOf,
    },
    localization: { timeFormatter: clockOf },
  };
}
