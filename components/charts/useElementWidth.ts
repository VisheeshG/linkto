"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * Width of an element in whole pixels, kept current with a ResizeObserver.
 * `null` until the element has been measured (on the server and during the
 * first client render), so callers can show a sized placeholder and avoid a
 * hydration mismatch.
 */
export function useElementWidth(ref: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = (next: number) => {
      const rounded = Math.floor(next);
      setWidth((prev) => (prev === rounded ? prev : rounded));
    };
    update(element.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) update(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}
