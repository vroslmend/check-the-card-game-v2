import { useCallback, useSyncExternalStore } from "react";

/** False on the server and while hydrating. A component that only ever mounts
 *  in the browser gets the real answer on its first render, so it does not draw
 *  one layout and jump to another. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
