import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface Props {
  title: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A titled box of the trading screen that fills the space it gets. */
export function Panel({ title, aside, className, children }: Props) {
  return (
    <section className={cn("flex min-h-0 min-w-0 flex-col bg-card", className)}>
      <header className="flex h-8 shrink-0 items-center justify-between gap-3 border-b px-3">
        <h2 className="text-xs font-semibold">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}
