import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";
import { StarGoals } from "@/components/trading/star-goals";
import type { Level } from "@/levels/level";

/** Explains what a level is about, how stars are earned, and offers hints. */
export function Briefing({ level, children }: { level: Level; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-5 text-sm leading-relaxed">
      <div className="flex flex-col gap-3 text-base">
        {level.briefing.map((text) => (
          <p key={text}>{text}</p>
        ))}
      </div>
      <StarGoals goals={level.goals} />
      <div className="flex flex-col border-t">
        {level.hints.map((hint, index) => (
          <details key={hint} className="group border-b py-2">
            <summary className="flex list-none items-center gap-1.5 font-medium">
              <ChevronRightIcon
                aria-hidden
                className="size-4 transition-transform group-open:rotate-90"
              />
              Hint {index + 1}
            </summary>
            <p className="pt-1 pl-5.5">{hint}</p>
          </details>
        ))}
      </div>
      {children}
    </div>
  );
}
