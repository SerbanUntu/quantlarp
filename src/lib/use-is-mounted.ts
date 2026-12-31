import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Tells if the browser has taken over from the server's first render. */
export function useIsMounted(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
