import type { Stars } from "@/scoring/session";

/** The best stars earned on each level. They can be raised, but never lowered. */
export class BestStars {
  static readonly NONE = new BestStars({});

  private constructor(private readonly byLevel: Readonly<Record<string, Stars>>) {}

  static from(saved: Readonly<Record<string, Stars>>): BestStars {
    return new BestStars({ ...saved });
  }

  of(level: number): Stars {
    return this.byLevel[level] ?? 0;
  }

  /**
   * Adds the result of an attempt.
   *
   * @param level the number of the level
   * @param stars the stars of the attempt
   * @return the same stars, or higher ones if the attempt was better
   */
  raise(level: number, stars: Stars): BestStars {
    if (stars <= this.of(level)) return this;
    return new BestStars({ ...this.byLevel, [level]: stars });
  }

  /** Keeps the higher stars of both for every level. */
  combine(other: BestStars): BestStars {
    return Object.entries(other.byLevel).reduce<BestStars>(
      (best, [level, stars]) => best.raise(Number(level), stars),
      this,
    );
  }

  toJSON(): Readonly<Record<string, Stars>> {
    return this.byLevel;
  }
}
