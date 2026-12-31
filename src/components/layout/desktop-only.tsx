"use client";

import { MonitorIcon } from "lucide-react";
import { type ReactNode, useSyncExternalStore } from "react";

const TOUCH_DEVICE = "(pointer: coarse)";

function subscribe(listener: () => void): () => void {
  const query = window.matchMedia(TOUCH_DEVICE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/** Replaces the whole site with a short notice on phones and tablets. */
export function DesktopOnly({ children }: { children: ReactNode }) {
  const isTouchDevice = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(TOUCH_DEVICE).matches,
    () => false,
  );
  return (
    <>
      <div className="flex flex-1 flex-col pointer-coarse:hidden">{!isTouchDevice && children}</div>
      <div className="hidden flex-1 flex-col items-center justify-center gap-4 p-8 text-center pointer-coarse:flex">
        <MonitorIcon aria-hidden className="size-10" />
        <p className="text-lg text-balance">
          QuantLarp only works on a desktop computer. Open it there to play.
        </p>
      </div>
    </>
  );
}
