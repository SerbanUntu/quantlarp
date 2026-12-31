"use client";

import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useIsMounted } from "@/lib/use-is-mounted";

const THEMES = [
  { id: "system", name: "System theme", Icon: MonitorIcon },
  { id: "light", name: "Light theme", Icon: SunIcon },
  { id: "dark", name: "Dark theme", Icon: MoonIcon },
] as const;

/** Switches between the system, light and dark themes. */
export function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const isMounted = useIsMounted();
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      spacing={0}
      aria-label="Theme"
      value={isMounted ? (theme ?? "system") : ""}
      onValueChange={(next) => next && setTheme(next)}
    >
      {THEMES.map(({ id, name, Icon }) => (
        <ToggleGroupItem key={id} value={id} aria-label={name} title={name}>
          <Icon />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
