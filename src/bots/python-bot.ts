import type { PyodideInterface } from "pyodide";
import { z } from "zod";
import type { Venue } from "@/domain/instrument";
import type { OwnTrade } from "@/market/account";
import { PLAYER } from "@/market/market";
import type { MarketView, PlayerAction } from "@/market/market-view";

const ordersSchema = z.array(
  z.tuple([z.string(), z.number().int().positive().nullable(), z.number().int()]),
);

const replySchema = z.union([
  z.object({ error: z.string() }),
  z.object({ value: z.string().nullable() }),
]);

/** Thrown when the player's code fails, with a message meant for the player. */
export class BotError extends Error {}

const OWN_BROKER = "You";

function brokerOf(trader: string): string {
  return trader === PLAYER ? OWN_BROKER : trader;
}

type Call = (argument: string) => string;

function ask(call: Call, argument: string): string | null {
  const reply = replySchema.parse(JSON.parse(call(argument)));
  if ("error" in reply) throw new BotError(reply.error);
  return reply.value;
}

/** Runs the player's Python code on one market. */
export class PythonBot {
  private readonly run: Call;

  /**
   * Loads the player's code.
   *
   * @param python the running Python
   * @param code the player's code
   * @param showsBrokers whether the bot may see who sent each order
   * @throws BotError if the code cannot be loaded
   */
  constructor(
    python: PyodideInterface,
    code: string,
    private readonly showsBrokers: boolean,
  ) {
    ask(python.globals.get("load_bot") as Call, code);
    this.run = python.globals.get("run_bot") as Call;
  }

  /**
   * Asks the bot for its orders, which replace its earlier ones.
   *
   * @param view the market as the bot sees it
   * @param ownTrades the trades of the bot since its last turn
   * @return the actions to send
   * @throws BotError if the code fails or returns something invalid
   */
  decide(view: MarketView, ownTrades: readonly OwnTrade[]): PlayerAction[] {
    const answer = ask(this.run, writeState(view, ownTrades, this.showsBrokers));
    const orders = ordersSchema.safeParse(JSON.parse(answer ?? "[]"));
    if (!orders.success) throw new BotError("run returned an order with an invalid price");
    const venues = new Map(view.books.map(({ venue }) => [venue.symbol, venue] as const));
    return [
      { kind: "cancel-all" },
      ...orders.data
        .filter(([, , quantity]) => quantity !== 0)
        .map(([symbol, limit, quantity]): PlayerAction => {
          const venue: Venue | undefined = venues.get(symbol);
          if (!venue) throw new BotError(`There is no instrument called ${symbol}`);
          const side = quantity > 0 ? "buy" : "sell";
          return { kind: "place", venue, side, limit, quantity: Math.abs(quantity) };
        }),
    ];
  }
}

function writeState(
  view: MarketView,
  ownTrades: readonly OwnTrade[],
  showsBrokers: boolean,
): string {
  return JSON.stringify({
    tick: view.tick,
    ticks: view.ticks,
    cash: view.cash,
    position: view.positions,
    books: Object.fromEntries(
      view.books.map(({ venue, bids, asks }) => [
        venue.symbol,
        {
          bids: bids.map(({ price, quantity }) => [price, quantity]),
          asks: asks.map(({ price, quantity }) => [price, quantity]),
        },
      ]),
    ),
    trades: view.trades.map(({ venue, price, quantity, takerSide, taker }) => [
      venue.symbol,
      price,
      takerSide === "buy" ? quantity : -quantity,
      showsBrokers ? brokerOf(taker) : null,
    ]),
    myTrades: ownTrades.map(({ symbol, side, price, quantity }) => [
      symbol,
      price,
      side === "buy" ? quantity : -quantity,
      showsBrokers ? OWN_BROKER : null,
    ]),
    news: view.news.map(({ headline, source }) => [headline, source]),
  });
}
