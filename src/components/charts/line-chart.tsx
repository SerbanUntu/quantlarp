"use client";

import { createChart, LineSeries } from "lightweight-charts";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { chartOptions, chartTime, themeColour } from "@/components/charts/chart-theme";
import type { Level } from "@/levels/level";

export interface Line {
  readonly name: string;
  readonly colour: "line" | "line-quiet";
  readonly values: readonly number[];
}

interface Props {
  level: Level;
  lines: readonly Line[];
  format: (value: number) => string;
}

/** Draws one or two lines with a value for every tick, and shows the values on hover. */
export function LineChart({ level, lines, format }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const { resolvedTheme } = useTheme();

  // biome-ignore lint/correctness/useExhaustiveDependencies: the theme decides the colours
  useEffect(() => {
    if (!box.current) return;
    const chart = createChart(box.current, chartOptions(level));
    chart.applyOptions({
      layout: { attributionLogo: false },
      handleScroll: false,
      handleScale: false,
    });
    for (const { values, colour } of [...lines].reverse()) {
      const series = chart.addSeries(LineSeries, {
        color: themeColour(colour),
        lineWidth: 2,
        lastValueVisible: false,
        priceLineVisible: false,
        priceFormat: { type: "custom", formatter: format, minMove: 1 },
      });
      series.setData(values.map((value, tick) => ({ time: chartTime(level, tick), value })));
    }
    chart.timeScale().fitContent();
    chart.subscribeCrosshairMove(({ logical }) =>
      setHovered(logical === undefined ? null : Math.round(logical)),
    );
    return () => chart.remove();
  }, [level, lines, format, resolvedTheme]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul className="flex shrink-0 gap-5 px-3 pt-2 text-xs">
        {lines.map(({ name, colour, values }) => (
          <li key={name} className="flex items-center gap-1.5">
            <span className="h-0.5 w-3" style={{ background: `var(--${colour})` }} />
            {name}
            <span className="figures">
              {format(values[hovered ?? values.length - 1] ?? values.at(-1) ?? 0)}
            </span>
          </li>
        ))}
      </ul>
      <div className="relative min-h-0 flex-1">
        <div ref={box} className="absolute inset-0" />
      </div>
    </div>
  );
}
