import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { messageOf } from '../core/ApiClient';
import type { AppCore } from '../core/AppCore';
import type { Observable } from '../core/Observable';

export const CoreContext = createContext<AppCore | null>(null);
export function useCore(): AppCore {
  const core = useContext(CoreContext);
  if (!core) throw new Error('CoreContext is missing');
  return core;
}

export const useObservable = <T,>(source: Observable<T>): T =>
  useSyncExternalStore(source.subscribe, source.get, source.get);

/** The current time, updated every half minute, so the age of the data stays right. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Shows the saved copy at once, then asks the service for a fresh one. */
export function useSnapshot<T>(path: string) {
  const { data } = useCore();
  const snapshot = useObservable(data.watch<T>(path));
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<{ message: string; at: number } | null>(null);
  const request = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++request.current;
    setLoading(true);
    setFailure(null);
    try {
      await data.refresh<T>(path);
    } catch (problem) {
      if (mine === request.current) setFailure({ message: messageOf(problem), at: Date.now() });
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }, [data, path]);

  useEffect(() => {
    void data.load<T>(path);
    void reload();
    return () => { request.current++; };
  }, [data, path, reload]);

  // A failed read is old news once a newer copy arrives, for example after synchronisation.
  const error = failure && !(snapshot && snapshot.fetchedAt > failure.at) ? failure.message : null;
  return { snapshot, loading, error, reload };
}
