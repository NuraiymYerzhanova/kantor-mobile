import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiClient, messageOf } from './ApiClient';

/** Loads one address and keeps the three states of a read: loading, data, error. */
export function useData<T>(api: ApiClient, path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const request = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const result = await api.get<T>(path);
      if (request === latest.current) setData(result); // ignore an answer to an older request
    } catch (problem) {
      if (request === latest.current) setError(messageOf(problem));
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [api, path]);

  useEffect(() => {
    setData(null);
    void reload();
    return () => { latest.current++; };
  }, [reload]);

  return { data, error, loading, reload };
}
