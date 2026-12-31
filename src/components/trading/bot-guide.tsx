const BROKER_ROW = ["trade.broker", "Which broker sent the order behind a trade, or You"] as const;

const PARTS: readonly { title: string; rows: readonly (readonly [string, string])[] }[] = [
  {
    title: "What your bot receives",
    rows: [
      ["state.tick", "The current tick, from 0 up to state.ticks"],
      ["state.ticks", "How many ticks the session lasts"],
      ["state.position[symbol]", "Units you hold, negative when you are short"],
      ["state.cash", "Your cash in euros, which starts at 0"],
      ["state.books[symbol]", "The order book, with bids and asks"],
      ["state.trades", "Trades of everybody since the last tick"],
      ["trade.symbol, trade.price, trade.quantity", "What was traded, for each trade in a list"],
      ["state.my_trades", "Your own trades since the last tick"],
      ["state.news", "New headlines, each with headline and source"],
    ],
  },
  {
    title: "Inside a book",
    rows: [
      ["book.best_bid", "The highest price somebody pays, or None"],
      ["book.best_ask", "The lowest price somebody sells at, or None"],
      ["book.bids", "Pairs of price and quantity, best first"],
      ["book.asks", "Pairs of price and quantity, best first"],
    ],
  },
  {
    title: "What your bot returns",
    rows: [
      ['Order("ABC", 10.25, 5)', "Buy up to 5 at 10.25 or lower"],
      ['Order("ABC", 10.40, -5)', "Sell up to 5 at 10.40 or higher"],
      ['Order("ABC", None, 5)', "Buy 5 at the best price available"],
    ],
  },
];

/** Lists everything a bot can read and return. */
export function BotGuide({ showsBrokers }: { showsBrokers: boolean }) {
  return (
    <div className="flex flex-col gap-6 text-sm">
      <p>
        Write a class called Trader. Its run method is called on every tick and returns a list of
        orders. They replace the orders from the tick before. Anything you store on self is kept
        until the session ends.
      </p>
      {PARTS.map(({ title, rows }, index) => (
        <section key={title}>
          <h3 className="mb-1 font-semibold">{title}</h3>
          <dl>
            {(showsBrokers && index === 0 ? [...rows, BROKER_ROW] : rows).map(([code, meaning]) => (
              <div key={code} className="grid grid-cols-[13rem_1fr] gap-3 border-t py-1.5">
                <dt className="font-mono text-xs leading-5">{code}</dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p>
        In both trade lists, a negative quantity is a sale. In the list of all trades it means that
        the seller accepted a waiting bid. An order that would take you over the position limit,
        counting your other orders on the same side, is rejected. You can use print, the Python
        standard library and NumPy.
      </p>
    </div>
  );
}
