import { z } from "zod";
import { BestStars } from "@/progress/best-stars";
import type { Stars } from "@/scoring/session";

const KEY = "quant-game/progress/1";

const starsSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);

const progressSchema = z.object({
  stars: z.record(z.string(), starsSchema).catch({}).transform(BestStars.from),
  code: z.record(z.string(), z.string()).catch({}),
  usesVim: z.boolean().catch(false),
});

export type Progress = z.infer<typeof progressSchema>;

const EMPTY: Progress = { stars: BestStars.NONE, code: {}, usesVim: false };

function load(): Progress {
  try {
    return progressSchema.parse(JSON.parse(localStorage.getItem(KEY) ?? ""));
  } catch {
    return EMPTY;
  }
}

class ProgressStore {
  private current: Progress | null = null;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    const reload = (event: StorageEvent) => {
      if (event.key !== KEY) return;
      this.current = null;
      listener();
    };
    this.listeners.add(listener);
    window.addEventListener("storage", reload);
    return () => {
      this.listeners.delete(listener);
      window.removeEventListener("storage", reload);
    };
  };

  read = (): Progress => {
    this.current ??= load();
    return this.current;
  };

  readOnServer = (): Progress => EMPTY;

  /** Saves the stars of a level if they are better than before. */
  raiseStars(level: number, stars: Stars): void {
    this.write({ stars: this.read().stars.raise(level, stars) });
  }

  saveCode(level: number, code: string): void {
    this.write({ code: { ...this.read().code, [level]: code } });
  }

  saveUsesVim(usesVim: boolean): void {
    this.write({ usesVim });
  }

  private write(change: Partial<Progress>): void {
    const next = { ...this.read(), ...change };
    this.current = { ...next, stars: next.stars.combine(load().stars) };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.current));
    } catch {
      console.warn("The browser did not save your progress");
    }
    for (const listener of this.listeners) listener();
  }
}

/** The stars, bot code and editor choice kept in this browser. */
export const progressStore = new ProgressStore();
