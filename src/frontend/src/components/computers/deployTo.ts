const KEY = 'bidadyu:hedefler';

/** Seçili bilgisayarlarla yeni dağıtım sihirbazını açar. */
export const deployTo = (ids: string[]) => {
  sessionStorage.setItem(KEY, JSON.stringify(ids));
  window.location.hash = 'dagitimlar?yeni=1&hedef=secili';
};

export const takeTargets = (): string[] => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
};
