import type { Level } from "@/levels/level";
import type { OwnTrade, ProfitParts } from "@/market/account";
import { Market } from "@/market/market";
import type { PlayerAction, Strategy } from "@/market/market-view";
import { SeededRandom } from "@/market/random";

export type Stars = 0 | 1 | 2 | 3;

export interface SessionResult {
  readonly seed: string;
  readonly profit: number;
  readonly referenceProfit: number;
  readonly share: number;
  readonly stars: Stars;
  readonly brokeLossLimit: boolean;
  readonly parts: ProfitParts;
  readonly profits: readonly number[];
  readonly referenceProfits: readonly number[];
  readonly trades: readonly OwnTrade[];
}

/** One attempt at a level, on the market made from one seed. */
export class Session {
  readonly market: Market;
  readonly profits: number[];
  private broken = false;

  constructor(
    readonly level: Level,
    readonly seed: string,
  ) {
    this.market = new Market(level.createMarket(new SeededRandom(seed)), level.ticks);
    this.profits = [this.market.profit()];
  }

  get isOver(): boolean {
    return this.broken || this.market.isOver;
  }

  get brokeLossLimit(): boolean {
    return this.broken;
  }

  step(): void {
    if (this.isOver) return;
    this.market.step();
    const profit = this.market.profit();
    this.profits.push(profit);
    if (profit <= -this.level.goals.maximumLoss) this.broken = true;
  }

  /**
   * Compares the attempt with the reference strategy on the same market.
   *
   * @param reference the finished reference session for this seed
   * @return the profits, the stars and the trades
   */
  result(reference = playReference(this.level, this.seed)): SessionResult {
    const { level, seed, market, profits } = this;
    const profit = market.profit();
    const referenceProfit = reference.market.profit();
    const share = profit / Math.max(referenceProfit, level.smallestReference);
    return {
      seed,
      profit,
      referenceProfit,
      share,
      stars: this.broken ? 0 : starsFor(level, share),
      brokeLossLimit: this.broken,
      parts: market.account.profitParts(profit),
      profits,
      referenceProfits: reference.profits,
      trades: market.account.trades,
    };
  }
}

export const PRACTISE_MARKETS = 10;
export const SUBMIT_MARKETS = 5;

/**
 * Scores a bot by its median result over multiple markets.
 *
 * @param level the level that was played
 * @param results one result for each market
 * @return the stars and the median share of the reference profit
 */
export function scoreSubmission(
  level: Level,
  results: readonly Pick<SessionResult, "share" | "brokeLossLimit">[],
): { stars: Stars; share: number } {
  const shares = results
    .map(({ share, brokeLossLimit }) => (brokeLossLimit ? Math.min(share, 0) : share))
    .sort((a, b) => a - b);
  const share = shares[Math.floor(shares.length / 2)] ?? 0;
  return { stars: starsFor(level, share), share };
}

function starsFor(level: Level, share: number): Stars {
  const { oneStar, twoStars, threeStars } = level.goals;
  if (share >= threeStars) return 3;
  if (share >= twoStars) return 2;
  return share >= oneStar ? 1 : 0;
}

/** Plays the reference strategy of a level on the market made from one seed. */
export function playReference(level: Level, seed: string): Session {
  const strategy = level.createReference(new SeededRandom(seed).fork("reference"));
  return playStrategy(level, seed, strategy);
}

/**
 * Plays a whole level with a strategy.
 *
 * @param level the level to play
 * @param seed the seed of the market
 * @param strategy what decides the orders
 * @param reactionTicks how many extra ticks pass before the orders are sent
 * @return the finished session
 */
export function playStrategy(
  level: Level,
  seed: string,
  strategy: Strategy,
  reactionTicks = 0,
): Session {
  const session = new Session(level, seed);
  const waiting: PlayerAction[][] = [];
  while (!session.isOver) {
    waiting.push(strategy.decide(session.market.view()));
    if (waiting.length > reactionTicks) {
      for (const action of waiting.shift() ?? []) session.market.send(action);
    }
    session.step();
  }
  return session;
}
