import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api';

export interface Resource<T> {
  /** İlk yanıt gelene kadar null */
  data: T | null;
  /** Son istek başarısız oldu; data varsa eski olabilir */
  failed: boolean;
  /** Son başarılı yanıtın zamanı */
  updatedAt: number | null;
  reload: () => Promise<void>;
}

interface State<T> {
  url: string | null;
  data: T | null;
  failed: boolean;
  updatedAt: number | null;
}

/** Adresi yükler ve sayfa görünürken verilen aralıkla yeniler. Adres null ise istek göndermez. */
export const useResource = <T>(url: string | null, intervalMs?: number): Resource<T> => {
  const [state, setState] = useState<State<T>>({ url, data: null, failed: false, updatedAt: null });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!url) return;
    const request = ++latest.current;
    try {
      const res = await api.get<T>(url);
      if (request === latest.current) setState({ url, data: res.data, failed: false, updatedAt: Date.now() });
    } catch {
      if (request === latest.current) setState((s) => ({ ...s, failed: true }));
    }
  }, [url]);

  useEffect(() => {
    const counter = latest;
    void reload();
    return () => {
      counter.current++;
    };
  }, [reload]);

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void reload();
    };
    const timer = intervalMs ? setInterval(refresh, intervalMs) : undefined;
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [reload, intervalMs]);

  return useMemo(
    () => ({ data: state.data, failed: state.failed, updatedAt: state.updatedAt, reload }),
    [state, reload],
  );
};
