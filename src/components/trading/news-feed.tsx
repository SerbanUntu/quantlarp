import type { NewsItem } from "@/domain/order";
import type { Level } from "@/levels/level";
import { formatClock } from "@/lib/format";

interface Props {
  level: Level;
  news: readonly NewsItem[];
}

/** Lists the headlines so far, newest first, numbered as on the chart. */
export function NewsFeed({ level, news }: Props) {
  if (news.length === 0) {
    return <p className="p-3 text-sm text-muted-foreground">No headlines yet.</p>;
  }
  return (
    <ol className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
      {news
        .map((item, index) => ({ ...item, place: index + 1 }))
        .reverse()
        .map(({ tick, headline, source, place }) => (
          <li
            key={place}
            className="grid animate-in grid-cols-[1.5rem_1fr] gap-x-2 border-b px-3 py-2.5 fade-in slide-in-from-top-1 motion-reduce:animate-none"
          >
            <span className="figures text-xs leading-5 text-muted-foreground">{place}</span>
            <span>
              <span className="block text-sm leading-5 font-medium text-pretty">{headline}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {source}, <span className="figures">{formatClock(level, tick)}</span>
              </span>
            </span>
          </li>
        ))}
    </ol>
  );
}
