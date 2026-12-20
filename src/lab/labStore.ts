import { useSyncExternalStore } from "react";
import { browserStore, clearSession, loadSession, saveSession, type KeyValueStore } from "./storage";
import type { LabSession } from "./types";

/** The lab's state: the session in memory, and whether its last change reached localStorage. */
export interface LabState {
  session: LabSession | null;
  saved: boolean;
}

export interface LabStore {
  get(): LabState;
  set(session: LabSession): void;
  update(fn: (s: LabSession) => LabSession): void;
  clear(): void;
  subscribe(listener: () => void): () => void;
}

export function createLabStore(kv: KeyValueStore | null): LabStore {
  const loaded = loadSession(kv);
  let state: LabState = { session: loaded, saved: loaded !== null };
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const l of listeners) l();
  };
  const set = (session: LabSession) => {
    state = { session, saved: saveSession(kv, session) };
    emit();
  };
  return {
    get: () => state,
    set,
    update: (fn) => {
      if (state.session) set(fn(state.session));
    },
    clear: () => {
      clearSession(kv);
      state = { session: null, saved: false };
      emit();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

let shared: LabStore | null = null;

/** The app's lab store (created on first use, backed by this browser's localStorage). */
export function labStore(): LabStore {
  shared ??= createLabStore(browserStore());
  return shared;
}

export function useLab(): LabState {
  const store = labStore();
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
