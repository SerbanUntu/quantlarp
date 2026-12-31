import Link from "next/link";
import { ThemeSwitch } from "@/components/layout/theme-switch";
import { TotalStars } from "@/components/layout/total-stars";
import { LEVELS } from "@/levels";

/** The bar at the top of every page. */
export function Header() {
  return (
    <header className="flex h-12 shrink-0 items-center gap-6 border-b bg-card px-6">
      <Link href="/" className="font-semibold tracking-tight [font-stretch:112%]">
        QuantLarp
      </Link>
      <div className="ml-auto flex items-center gap-5">
        <TotalStars levels={LEVELS.map(({ number }) => number)} />
        <ThemeSwitch />
      </div>
    </header>
  );
}
