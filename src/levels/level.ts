import type { MarketSetup } from "@/market/market";
import type { Strategy } from "@/market/market-view";
import type { SeededRandom } from "@/market/random";

export type Panel = "chart" | "book" | "trades" | "news" | "exchanges" | "futures" | "options";

export interface Debrief {
  readonly mechanism: readonly string[];
  readonly realWorld: readonly string[];
  readonly takeaway: string;
}

export interface Goals {
  readonly oneStar: number;
  readonly twoStars: number;
  readonly threeStars: number;
  readonly maximumLoss: number;
}

export interface Level {
  readonly number: number;
  readonly title: string;
  readonly topic: string;
  readonly mode: "manual" | "bot";
  readonly briefing: readonly string[];
  readonly hints: readonly string[];
  readonly solution: string;
  readonly panels: readonly Panel[];
  readonly ticks: number;
  readonly tickMillis: number;
  readonly opensAt: number;
  readonly secondsPerTick: number;
  readonly countsDays?: boolean;
  readonly showsBrokers?: boolean;
  readonly candleTicks: number;
  readonly smallestReference: number;
  readonly goals: Goals;
  readonly starterCode: string | null;
  readonly debrief: Debrief;
  createMarket(random: SeededRandom): MarketSetup;
  createReference(random: SeededRandom): Strategy;
  createSimple(): Strategy;
}
