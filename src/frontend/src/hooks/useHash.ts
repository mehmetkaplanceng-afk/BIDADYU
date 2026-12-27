import { useMemo, useSyncExternalStore } from 'react';

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

/** Açık sayfa adres çubuğunda tutulur (#sayfa?ad=deger); yenileme ve geri tuşu çalışır. */
export const useRoute = () => {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash.slice(1));
  return useMemo(() => {
    const [page, query] = hash.split('?');
    return { page, params: new URLSearchParams(query) };
  }, [hash]);
};
