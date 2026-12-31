import { useSyncExternalStore } from "react";
import { type Progress, progressStore } from "@/progress/progress-store";

/** Gives the saved progress and updates when it changes. */
export function useProgress(): Progress {
  return useSyncExternalStore(
    progressStore.subscribe,
    progressStore.read,
    progressStore.readOnServer,
  );
}
