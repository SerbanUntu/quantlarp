import type { Candle } from "@/market/candles";
import type { SessionResult } from "@/scoring/session";

export interface BotRun {
  readonly result: SessionResult;
  readonly candles: Readonly<Record<string, readonly Candle[]>>;
  readonly positions: Readonly<Record<string, readonly number[]>>;
  readonly output: readonly string[];
  readonly rejected: number;
}

export interface BotRequest {
  readonly level: number;
  readonly code: string;
  readonly seeds: readonly string[];
}

export type BotReply =
  | { readonly kind: "ready" }
  | { readonly kind: "progress"; readonly done: number }
  | { readonly kind: "finished"; readonly runs: readonly BotRun[] }
  | { readonly kind: "failed"; readonly reason: string; readonly output: readonly string[] };
