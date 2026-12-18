import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

interface ApiState<T> {
  data: T | null;
  failed: boolean;
  loading: boolean;
  refreshing: boolean;
}

/**
 * Loads one screen's data: on first focus, again quietly whenever the screen regains focus, and on pull to refresh.
 * `load` is null while its inputs are not known yet (no workspace chosen).
 */
export function useApi<T>(load: (() => Promise<T>) | null, key: string) {
  const [state, setState] = useState<ApiState<T>>({ data: null, failed: false, loading: true, refreshing: false });
  const latest = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const loadedKey = useRef<string | null>(null);

  const run = useCallback(
    async (mode: "load" | "refresh" | "quiet") => {
      const fn = loadRef.current;
      if (!fn) return;
      const id = ++latest.current;
      if (mode !== "quiet") setState((s) => ({ ...s, failed: false, loading: mode === "load", refreshing: mode === "refresh" }));
      try {
        const data = await fn();
        if (id !== latest.current) return;
        loadedKey.current = key;
        setState({ data, failed: false, loading: false, refreshing: false });
      } catch {
        if (id !== latest.current) return;
        // A quiet refresh that fails keeps what is on screen.
        setState((s) => (mode === "quiet" && s.data ? s : { data: null, failed: true, loading: false, refreshing: false }));
      }
    },
    [key],
  );

  useFocusEffect(
    useCallback(() => {
      void run(loadedKey.current === key ? "quiet" : "load");
    }, [run, key]),
  );

  return { ...state, refresh: () => void run("refresh"), retry: () => void run("load") };
}
