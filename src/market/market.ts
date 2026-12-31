import {
  type Exchange,
  type Instrument,
  payoffOf,
  type Venue,
  venueKey,
} from "@/domain/instrument";
import { type NewsItem, Order, type Side, signOf, type Trade } from "@/domain/order";
import { Account } from "@/market/account";
import type { MarketView, OpenOrder, PlayerAction } from "@/market/market-view";
import { OrderBook } from "@/market/order-book";

export const PLAYER = "player";

export interface Desk {
  readonly tick: number;
  book(venue: Venue): OrderBook;
  middle(venue: Venue): number;
  isOpen(venue: Venue): boolean;
  position(symbol: string): number;
  tradesLastTick(): readonly Trade[];
  place(venue: Venue, side: Side, limit: number | null, quantity: number): void;
  cancelAll(venue: Venue): void;
  publish(headline: string, source: string): void;
}

export interface SimulatedTrader {
  readonly name: string;
  act(desk: Desk): void;
}

export interface AgreedPosition {
  readonly symbol: string;
  readonly quantity: number;
  readonly price: number;
}

/** What each unit still held or owed at the end of the session costs, in cents. */
export interface ClosingPenalty {
  readonly symbol: string;
  readonly perUnit: number;
}

export interface MarketSetup {
  readonly instruments: readonly Instrument[];
  readonly exchanges: readonly Exchange[];
  readonly venues: readonly Venue[];
  readonly startPrices: Readonly<Record<string, number>>;
  readonly traders: readonly SimulatedTrader[];
  readonly warmupTicks: number;
  readonly agreed?: AgreedPosition;
  readonly closingPenalty?: ClosingPenalty;
}

interface PendingAction {
  readonly action: PlayerAction;
  readonly arrival: number;
}

/** Runs the exchanges, the simulated traders and the player's orders, one tick at a time. */
export class Market {
  readonly account = new Account();
  readonly tape: Trade[] = [];
  readonly news: NewsItem[] = [];
  readonly rejections: { readonly tick: number; readonly reason: string }[] = [];

  private readonly books = new Map<string, OrderBook>();
  private readonly middles = new Map<string, number>();
  private readonly pastMiddles = new Map<string, number[]>();
  private readonly positions = new Map<string, number>();
  private readonly instrumentsBySymbol: ReadonlyMap<string, Instrument>;
  private readonly desks: readonly { readonly trader: SimulatedTrader; readonly desk: Desk }[];
  private pending: PendingAction[] = [];
  private nextId = 1;
  private now: number;
  private tickTradesStart = 0;
  private previousTradesStart = 0;
  private tickNewsStart = 0;

  constructor(
    private readonly setup: MarketSetup,
    readonly ticks: number,
  ) {
    this.instrumentsBySymbol = new Map(
      setup.instruments.map((instrument) => [instrument.symbol, instrument] as const),
    );
    for (const venue of setup.venues) {
      const start = setup.startPrices[venue.symbol];
      if (start === undefined) throw new Error(`No start price for ${venue.symbol}`);
      this.books.set(venueKey(venue), new OrderBook());
      this.middles.set(venueKey(venue), start);
      this.pastMiddles.set(venueKey(venue), []);
    }
    this.desks = setup.traders.map((trader) => ({ trader, desk: this.deskFor(trader.name) }));
    this.now = this.firstTick - 1;
    while (this.now < 0) this.step();
    if (setup.agreed) {
      const { symbol, quantity, price } = setup.agreed;
      this.account.open(symbol, quantity, price, this.priceOf(symbol));
    }
  }

  get firstTick(): number {
    return -this.setup.warmupTicks;
  }

  get tick(): number {
    return this.now;
  }

  get isOver(): boolean {
    return this.now >= this.ticks;
  }

  /** The instruments that trade at this moment. */
  get instruments(): readonly Instrument[] {
    return this.setup.instruments.filter((instrument) => this.isListed(instrument));
  }

  get exchanges(): readonly Exchange[] {
    return this.setup.exchanges;
  }

  /** The markets that are open at this moment. */
  get venues(): readonly Venue[] {
    return this.setup.venues.filter((venue) => this.isOpen(venue));
  }

  /** Sends an action of the player, which arrives after the delay of the exchange. */
  send(action: PlayerAction): void {
    const delay =
      action.kind === "place"
        ? this.exchange(action.venue.exchange).delayTicks
        : Math.min(...this.setup.exchanges.map(({ delayTicks }) => delayTicks));
    this.pending.push({ action, arrival: this.now + delay });
  }

  step(): void {
    this.now += 1;
    this.previousTradesStart = this.tickTradesStart;
    this.tickTradesStart = this.tape.length;
    this.tickNewsStart = this.news.length;
    this.settleExpired();
    this.handlePlayer();
    for (const { trader, desk } of this.desks) trader.act(desk);
    for (const venue of this.setup.venues) this.updateMiddle(venue);
    if (this.now === this.ticks) this.chargePenalty();
  }

  book(venue: Venue): OrderBook {
    const book = this.books.get(venueKey(venue));
    if (!book) throw new Error(`Unknown market ${venueKey(venue)}`);
    return book;
  }

  middle(venue: Venue): number {
    return this.middles.get(venueKey(venue)) ?? 0;
  }

  /** Gives the middle price at an earlier tick. */
  middleAt(venue: Venue, tick: number): number {
    return this.pastMiddles.get(venueKey(venue))?.[tick - this.firstTick] ?? this.middle(venue);
  }

  /** Gives the average middle price of an instrument over its exchanges. */
  priceOf(symbol: string): number {
    const venues = this.setup.venues.filter((venue) => venue.symbol === symbol);
    return venues.reduce((sum, venue) => sum + this.middle(venue), 0) / venues.length;
  }

  profit(): number {
    return this.account.profit((symbol) => this.priceOf(symbol));
  }

  openOrders(): OpenOrder[] {
    return this.venues.flatMap((venue) =>
      this.book(venue)
        .ordersOf(PLAYER)
        .map(({ id, side, limit, remaining }) => ({
          id,
          venue,
          side,
          price: limit ?? 0,
          quantity: remaining,
        })),
    );
  }

  view(): MarketView {
    const { instruments } = this;
    const positions = instruments.map(
      ({ symbol }) => [symbol, this.account.positionIn(symbol)] as const,
    );
    return {
      tick: this.now,
      ticks: this.ticks,
      instruments,
      exchanges: this.setup.exchanges,
      books: this.venues.map((venue) => ({
        venue,
        bids: this.book(venue).levels("buy"),
        asks: this.book(venue).levels("sell"),
      })),
      trades: this.tape.slice(this.tickTradesStart),
      news: this.news.slice(this.tickNewsStart),
      positions: Object.fromEntries(positions),
      cash: this.account.cash,
      openOrders: this.openOrders(),
    };
  }

  private exchange(id: string): Exchange {
    const exchange = this.setup.exchanges.find((candidate) => candidate.id === id);
    if (!exchange) throw new Error(`Unknown exchange ${id}`);
    return exchange;
  }

  private handlePlayer(): void {
    const arrived = this.pending.filter(({ arrival }) => arrival <= this.now);
    this.pending = this.pending.filter(({ arrival }) => arrival > this.now);
    for (const { action } of arrived) {
      if (action.kind === "place") this.placeForPlayer(action);
      else {
        for (const venue of this.setup.venues) {
          if (action.kind === "cancel") this.book(venue).cancel(action.id);
          else this.book(venue).cancelAll(PLAYER);
        }
      }
    }
  }

  private placeForPlayer(action: Extract<PlayerAction, { kind: "place" }>): void {
    const { venue, side, limit, quantity } = action;
    const instrument = this.instrumentsBySymbol.get(venue.symbol);
    if (!instrument) throw new Error(`Unknown instrument ${venue.symbol}`);
    if (!this.isListed(instrument)) {
      this.rejections.push({
        tick: this.now,
        reason: `Order rejected: ${instrument.name} expired`,
      });
      return;
    }
    const waiting = this.openOrders()
      .filter((order) => order.venue.symbol === venue.symbol && order.side === side)
      .reduce((sum, order) => sum + order.quantity, 0);
    const reach = signOf(side) * this.account.positionIn(venue.symbol) + waiting + quantity;
    if (reach > instrument.positionLimit) {
      const reason = `Order rejected: the ${venue.symbol} limit is ${instrument.positionLimit}`;
      this.rejections.push({ tick: this.now, reason });
      return;
    }
    this.place(PLAYER, venue, side, limit, quantity);
  }

  private place(
    owner: string,
    venue: Venue,
    side: Side,
    limit: number | null,
    quantity: number,
  ): void {
    const id = this.nextId++;
    const order = Order.create({ id, owner, venue, side, limit, quantity, tick: this.now });
    const { makerFee, takerFee } = this.exchange(venue.exchange);
    const middle = this.middle(venue);
    for (const { maker, price, quantity: units } of this.book(venue).place(order)) {
      const trade: Trade = {
        tick: this.now,
        venue,
        price,
        quantity: units,
        takerSide: side,
        maker: maker.owner,
        taker: owner,
      };
      this.tape.push(trade);
      this.move(owner, venue.symbol, signOf(side) * units);
      this.move(maker.owner, venue.symbol, -signOf(side) * units);
      if (owner === PLAYER) this.account.record(trade, true, takerFee, middle);
      if (maker.owner === PLAYER) this.account.record(trade, false, makerFee, middle);
    }
  }

  private move(owner: string, symbol: string, change: number): void {
    const key = `${owner}:${symbol}`;
    this.positions.set(key, (this.positions.get(key) ?? 0) + change);
  }

  private isListed({ listing }: Instrument): boolean {
    return !listing || (this.now >= listing.from && this.now < listing.until);
  }

  private isOpen({ symbol }: Venue): boolean {
    const instrument = this.instrumentsBySymbol.get(symbol);
    return instrument !== undefined && this.isListed(instrument);
  }

  private settleExpired(): void {
    for (const { symbol, contract, listing } of this.setup.instruments) {
      if (!contract || listing?.until !== this.now) continue;
      this.account.settle(symbol, payoffOf(contract, this.priceOf(contract.underlying)));
      for (const venue of this.setup.venues) {
        if (venue.symbol === symbol) this.book(venue).clear();
      }
    }
  }

  private chargePenalty(): void {
    const { closingPenalty } = this.setup;
    if (!closingPenalty) return;
    const left = Math.abs(this.account.positionIn(closingPenalty.symbol));
    this.account.charge(left * closingPenalty.perUnit);
  }

  private updateMiddle(venue: Venue): void {
    const key = venueKey(venue);
    if (this.isOpen(venue)) {
      const book = this.book(venue);
      const isOption = this.instrumentsBySymbol.get(venue.symbol)?.kind === "option";
      const bid = book.best("buy", PLAYER) ?? (isOption ? 0 : null);
      const ask = book.best("sell", PLAYER);
      if (bid !== null && ask !== null) this.middles.set(key, (bid + ask) / 2);
    }
    this.pastMiddles.get(key)?.push(this.middle(venue));
  }

  private deskFor(name: string): Desk {
    const now = () => this.now;
    return {
      get tick() {
        return now();
      },
      book: (venue) => this.book(venue),
      middle: (venue) => this.middle(venue),
      isOpen: (venue) => this.isOpen(venue),
      position: (symbol) => this.positions.get(`${name}:${symbol}`) ?? 0,
      tradesLastTick: () => this.tape.slice(this.previousTradesStart, this.tickTradesStart),
      place: (venue, side, limit, quantity) => this.place(name, venue, side, limit, quantity),
      cancelAll: (venue) => this.book(venue).cancelAll(name),
      publish: (headline, source) => this.news.push({ tick: this.now, headline, source }),
    };
  }
}
