import { useEffect, useRef, useState } from "react";

/** Wait before the first skeleton so a fast response never flashes. */
export const SKELETON_DELAY_MS = 180;

/** Once a skeleton is on screen, keep it at least this long so it does not flicker. */
export const SKELETON_MIN_MS = 400;

/**
 * `pending` is true only while there is no data yet.
 * A refetch that already has data should pass false so the current UI stays put.
 */
export function useSkeletonGate(
  pending: boolean,
  delayMs = SKELETON_DELAY_MS,
  minMs = SKELETON_MIN_MS,
) {
  const [visible, setVisible] = useState(false);
  const shownAt = useRef<number | null>(null);

  useEffect(() => {
    if (pending) {
      if (visible) return;
      const id = window.setTimeout(() => {
        shownAt.current = Date.now();
        setVisible(true);
      }, delayMs);
      return () => window.clearTimeout(id);
    }

    if (!visible) return;
    const elapsed = shownAt.current == null ? minMs : Date.now() - shownAt.current;
    const wait = Math.max(0, minMs - elapsed);
    const id = window.setTimeout(() => {
      shownAt.current = null;
      setVisible(false);
    }, wait);
    return () => window.clearTimeout(id);
  }, [pending, visible, delayMs, minMs]);

  return visible;
}
