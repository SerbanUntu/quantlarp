export const PYTHON_API = `
import json
import traceback
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Order:
    symbol: str
    price: float | None
    quantity: int

    def __post_init__(self):
        if int(self.quantity) != self.quantity:
            raise ValueError(f"The quantity must be a whole number, not {self.quantity}")
        if self.price is not None and not self.price > 0:
            raise ValueError(f"The price must be above zero, not {self.price}")


@dataclass(frozen=True)
class Trade:
    symbol: str
    price: float
    quantity: int
    broker: str | None = None


@dataclass(frozen=True)
class News:
    headline: str
    source: str


@dataclass
class Book:
    bids: list[tuple[float, int]] = field(default_factory=list)
    asks: list[tuple[float, int]] = field(default_factory=list)

    @property
    def best_bid(self):
        return self.bids[0][0] if self.bids else None

    @property
    def best_ask(self):
        return self.asks[0][0] if self.asks else None


@dataclass
class State:
    tick: int
    ticks: int
    cash: float
    position: dict[str, int]
    books: dict[str, Book]
    trades: list[Trade]
    my_trades: list[Trade]
    news: list[News]


def _levels(raw):
    return [(price / 100, quantity) for price, quantity in raw]


def _trades(raw):
    return [
        Trade(symbol, price / 100, quantity, broker) for symbol, price, quantity, broker in raw
    ]


def _read_state(text):
    raw = json.loads(text)
    return State(
        tick=raw["tick"],
        ticks=raw["ticks"],
        cash=raw["cash"] / 100,
        position=raw["position"],
        books={
            symbol: Book(_levels(book["bids"]), _levels(book["asks"]))
            for symbol, book in raw["books"].items()
        },
        trades=_trades(raw["trades"]),
        my_trades=_trades(raw["myTrades"]),
        news=[News(*item) for item in raw["news"]],
    )


def _write_orders(orders):
    result = []
    for order in orders or []:
        if not isinstance(order, Order):
            raise TypeError(f"run must return a list of Order objects, not {order!r}")
        price = None if order.price is None else round(float(order.price) * 100)
        result.append([order.symbol, price, int(order.quantity)])
    return json.dumps(result)


def _make_runner(code):
    space = {
        "__name__": "bot",
        "Order": Order,
        "Trade": Trade,
        "News": News,
        "Book": Book,
        "State": State,
    }
    exec(compile(code, "bot.py", "exec"), space)
    if "Trader" not in space:
        raise NameError("The code must define a class called Trader")
    trader = space["Trader"]()
    return lambda text: _write_orders(trader.run(_read_state(text)))


def _guarded(action):
    def call(argument):
        try:
            return json.dumps({"value": action(argument)})
        except Exception as error:
            frames = traceback.extract_tb(error.__traceback__)
            lines = [frame.lineno for frame in frames if frame.filename == "bot.py"]
            line = getattr(error, "lineno", None) or (lines[-1] if lines else None)
            place = f"Line {line}: " if line else ""
            return json.dumps({"error": f"{place}{type(error).__name__}: {error}"})
    return call


_runner = None


def _load(code):
    global _runner
    _runner = _make_runner(code)


load_bot = _guarded(_load)
run_bot = _guarded(lambda text: _runner(text))
`;
