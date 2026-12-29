import { useMemo, useSyncExternalStore } from 'react';

const ROUTE_EVENT = 'bidadyu:route';

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  window.addEventListener(ROUTE_EVENT, onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
    window.removeEventListener(ROUTE_EVENT, onChange);
  };
};

const parse = (hash: string) => {
  const [page, query] = hash.split('?');
  return { page, params: new URLSearchParams(query) };
};

/** Açık sayfa adres çubuğunda tutulur (#sayfa?ad=deger); yenileme ve geri tuşu çalışır. */
export const useRoute = () => {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash.slice(1));
  return useMemo(() => parse(hash), [hash]);
};

// Menüden geri dönüldüğünde süzgeçler korunur; açık panel ve sihirbaz korunmaz
const TRANSIENT = ['ac', 'yeni', 'paket', 'takip', 'hedef', 'yazilim', 'bilgisayar'];
const lastQuery = new Map<string, string>();

export const hrefFor = (page: string) => {
  const query = lastQuery.get(page);
  return query ? `#${page}?${query}` : `#${page}`;
};

/**
 * Açık sayfanın parametrelerini değiştirir; null değeri parametreyi kaldırır.
 * Süzgeçler geçmişe yazılmaz; push verilirse (panel açma gibi) geri tuşu öncekine döner.
 */
export const setRouteParams = (changes: Record<string, string | null>, push = false) => {
  const { page, params } = parse(window.location.hash.slice(1));
  for (const [key, value] of Object.entries(changes)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  const query = params.toString();
  const kept = new URLSearchParams(params);
  TRANSIENT.forEach((key) => kept.delete(key));
  lastQuery.set(page, kept.toString());
  window.history[push ? 'pushState' : 'replaceState'](null, '', query ? `#${page}?${query}` : `#${page}`);
  window.dispatchEvent(new Event(ROUTE_EVENT));
};
