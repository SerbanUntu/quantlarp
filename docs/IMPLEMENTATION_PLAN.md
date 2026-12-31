# Overview

Data flows one way, once per tick:

`seed -> Level -> Market (exchanges, simulated traders, news) -> MarketView -> player or bot -> orders -> Market`

| Path | Role |
|---|---|
| `src/domain/` | Rich types: `Price`, `Quantity`, `Order`, `Trade`, `Instrument`, `Position` |
| `src/market/` | Order books, matching, fees, simulated traders, news, option pricing, seeded randomness |
| `src/levels/` | One folder per level, named by number, plus the list of levels. Contains spoilers |
| `src/scoring/` | Profit, risk limits, reference profit and stars |
| `src/bots/` | The web worker that runs Python, and the Python types given to the player |
| `src/progress/` | Reads and writes stars and bot code in local storage |
| `src/app/`, `src/components/` | Pages, trading screen and controls |
| `scripts/test-levels.ts` | Plays every level with simple bots to check that it is fair |

`src/domain/`, `src/market/`, `src/levels/` and `src/scoring/` are plain TypeScript with no React and no browser access, so the same code runs on the page, in the worker and in scripts.

# Market

- Time moves in ticks. A manual level shows them at a readable speed, and a bot level runs them as fast as possible.
- Every exchange has one order book per instrument, with price then time priority. Limit, market and cancel orders are supported.
- Fees and order delay are set per exchange.
- Instruments are stocks, baskets, commodities, futures and options. Futures and options have an expiry and are settled in cash.
- Simulated traders place real orders in the same books as the player: noise traders, market makers, and traders with a goal of their own. Prices move because of their orders, so the player's orders also have an impact.
- Money is in euros.

# Levels

A level is an object with a title, a briefing, hints, instruments, exchanges, position limits, a length, visible panels, a function that builds its market from a seed, a reference strategy, star thresholds and a debrief.

- The mechanism always comes from a participant or a rule that has a real reason to exist. No two levels share a mechanism.
- The seed changes the details, such as timing, size and direction, so a level can be replayed.
- Some visible information is irrelevant on purpose.
- All levels are open from the start, ordered by difficulty.

| Level | Played | Topic |
|---|---|---|
| 1 | Manual trading | News feed for one stock |
| 2 | Bot | Market making on one stock |
| 3 | Manual trading | Reading an order book |
| 4 | Bot | Two related stocks |
| 5 | Manual trading | One stock on multiple exchanges |
| 6 | Bot | Baskets and their parts |
| 7 | Manual trading | Commodity futures |
| 8 | Bot | Trading against better informed traders |
| 9 | Manual trading | Options |
| 10 | Bot | Filling a large customer order |
| 11 | Manual trading | Options and their underlying stock around events |
| 12 | Bot | Multiple markets at once |

# Playing Manual trading

The player has a few minutes of market time. The game can be paused, which hides the market and blocks orders. The level ends when time runs out or when a risk limit is broken.

# Playing with a bot

The player writes a Python class `Trader` with a method `run(state)` that receives the market view and returns orders, similar to IMC Prosperity.

- "Practice" runs the bot on a visible market and shows charts, trades, printed output and errors. It can be used any number of times.
- "Submit" runs the bot on multiple unseen markets. The median result gives the stars.
- Python is downloaded when a bot level is opened. A bot that takes too long is stopped by ending its worker.

# Scoring

The reference strategy knows the mechanism and plays the same seed with the same limits, fees and delay as the player. Stars depend on the player's profit as a share of the reference profit, which removes most of the luck. Each level sets its own thresholds. Breaking the loss limit fails the level.

`just test` plays every level on many seeds, with levels running in parallel, and reports the stars of:

- a bot that does nothing, which must fail
- a simple bot that does not know the mechanism, which must fail
- the reference strategy, which must get three stars

# Debrief

Shown after a level ends. It has the stars, the profit over time against the reference, and where the profit came from: spread, price moves and fees. The explanation of the mechanism and its real-world equivalent are behind a "Reveal" button, so a level can be retried without spoilers.

# Trading screen

One screen is used by all levels, and each level picks its panels:

- Candles with volume
- Order book, one per exchange
- Recent trades
- News feed
- Futures table
- Options table, with calls and puts by strike
- Order entry
- Open orders, positions, profit and limits
- Python editor and output

# Home page

A grid of levels with number, title, topic, how it is played, and best stars. The header has the total stars and the theme switch.

# Progress

The best stars and the latest bot code for each level are saved, in local storage under one versioned key. A "Reset" button brings back the starting code. Data that cannot be read is treated as no progress.

# Order of work

1. Project setup: Next.js, Biome, scripts.
2. Domain types, order book, simulated traders and scoring.
3. Trading screen, home page, progress and debrief.
4. Python worker and editor.
5. Levels 1 to 3, with the level test script.
6. Levels 4 to 6, then 7 to 9, then 10 to 12, each group adding the instruments and panels it needs.
7. Deployment on Vercel.
