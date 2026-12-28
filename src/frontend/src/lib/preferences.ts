import { useSyncExternalStore } from 'react';

/** Kişisel görünüm tercihleri. Bu tarayıcıda saklanır; hassas bilgi içermez. */
export interface Preferences {
  theme: 'light' | 'dark' | 'system';
  motion: 'full' | 'reduced' | 'system';
  density: 'comfortable' | 'compact';
  sidebarCollapsed: boolean;
  computerView: 'table' | 'cards' | 'network';
  ticketView: 'list' | 'board';
  softwareView: 'table' | 'cards';
  hiddenColumns: string[];
  favorites: string[];
  ticketToasts: boolean;
  guideDone: boolean;
}

const KEY = 'bidadyu:tercihler';

const DEFAULTS: Preferences = {
  theme: 'system',
  motion: 'system',
  density: 'comfortable',
  sidebarCollapsed: false,
  computerView: 'table',
  ticketView: 'list',
  softwareView: 'cards',
  hiddenColumns: ['mac', 'agent'],
  favorites: [],
  ticketToasts: true,
  guideDone: false,
};

const read = (): Preferences => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
};

let current = read();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const systemReduced = window.matchMedia('(prefers-reduced-motion: reduce)');

export const isDark = () => (current.theme === 'system' ? systemDark.matches : current.theme === 'dark');
export const isReducedMotion = () => (current.motion === 'system' ? systemReduced.matches : current.motion === 'reduced');

const apply = () => {
  const root = document.documentElement;
  root.dataset.theme = isDark() ? 'dark' : 'light';
  root.dataset.motion = isReducedMotion() ? 'reduced' : 'full';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark() ? '#0b1220' : '#ffffff');
};

export const setPreferences = (changes: Partial<Preferences>) => {
  current = { ...current, ...changes };
  localStorage.setItem(KEY, JSON.stringify(current));
  apply();
  emit();
};

apply();
for (const query of [systemDark, systemReduced]) {
  query.addEventListener('change', () => {
    apply();
    emit();
  });
}
// Başka sekmede değişen tercih burada da geçerli olsun
window.addEventListener('storage', (event) => {
  if (event.key !== KEY) return;
  current = read();
  apply();
  emit();
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePreferences = () => useSyncExternalStore(subscribe, () => current);
export const useDark = () => useSyncExternalStore(subscribe, isDark);
export const useReducedMotion = () => useSyncExternalStore(subscribe, isReducedMotion);

export const toggleFavorite = (id: string) =>
  setPreferences({
    favorites: current.favorites.includes(id) ? current.favorites.filter((f) => f !== id) : [...current.favorites, id],
  });
