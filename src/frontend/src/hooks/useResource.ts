import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';

export interface Resource<T> {
  /** İlk yanıt gelene kadar null */
  data: T | null;
  /** Son istek başarısız oldu; data varsa eski olabilir */
  failed: boolean;
  reload: () => Promise<void>;
}

/** Adresi yükler ve sayfa görünürken verilen aralıkla yeniler. Adres null ise istek göndermez. */
export const useResource = <T>(url: string | null, intervalMs?: number): Resource<T> => {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!url) return;
    const request = ++latest.current;
    try {
      const res = await api.get<T>(url);
      if (request !== latest.current) return;
      setData(res.data);
      setFailed(false);
    } catch {
      if (request === latest.current) setFailed(true);
    }
  }, [url]);

  useEffect(() => {
    void reload();
    const refresh = () => {
      if (!document.hidden) void reload();
    };
    const timer = intervalMs ? setInterval(refresh, intervalMs) : undefined;
    document.addEventListener('visibilitychange', refresh);
    return () => {
      latest.current++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reload, intervalMs]);

  return { data, failed, reload };
};
