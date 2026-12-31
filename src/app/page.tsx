import { LevelList } from "@/components/home/level-list";
import { LEVELS } from "@/levels";

export default function HomePage() {
  const levels = LEVELS.map(({ number, title, topic, mode }) => ({ number, title, topic, mode }));
  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-14">
      <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance [font-stretch:112%]">
        Find the mechanism behind each market.
      </h1>
      <p className="mt-4 max-w-2xl text-muted-foreground">
        Stars are based on your performance compared to the reference bot/trader.
      </p>
      <LevelList levels={levels} />
      <p className="mt-10 text-xs text-muted-foreground">
        All companies are fictional. Charts by{" "}
        <a className="underline underline-offset-2" href="https://www.tradingview.com/">
          TradingView
        </a>
        .
      </p>
    </div>
  );
}
