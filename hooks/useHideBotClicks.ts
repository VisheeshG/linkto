"use client";

import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "linkto:hide-bot-clicks";
const DEFAULT = true;

const listeners = new Set<() => void>();
/** Used when storage is blocked (private mode), so the switch still works for the visit. */
let memory: boolean | null = null;

function read(): boolean {
  if (memory !== null) return memory;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === null ? DEFAULT : stored === "true";
  } catch {
    return DEFAULT;
  }
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  // Another tab changed the preference.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * "Hide bot clicks" preference, shared by every analytics view and remembered
 * across visits. On by default so numbers reflect genuine visitors. Every
 * component that uses it sees a change at once.
 */
export function useHideBotClicks(): [boolean, (value: boolean) => void] {
  const hideBots = useSyncExternalStore(subscribe, read, () => DEFAULT);

  const update = useCallback((value: boolean) => {
    try {
      localStorage.setItem(STORAGE_KEY, String(value));
      memory = null;
    } catch {
      memory = value;
    }
    for (const listener of listeners) listener();
  }, []);

  return [hideBots, update];
}
