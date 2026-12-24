import { useSyncExternalStore } from 'react';

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

/** Açık sayfa adres çubuğunda tutulur; yenileme ve geri tuşu çalışır. */
export const useHash = () => useSyncExternalStore(subscribe, () => window.location.hash.slice(1));
