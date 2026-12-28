const KEY = 'bidadyu:son-acilanlar';
const LIMIT = 5;

interface Recent {
  title: string;
  href: string;
}

export const recentItems = (): Recent[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
};

export const addRecent = (item: Recent) => {
  const list = [item, ...recentItems().filter((r) => r.href !== item.href)].slice(0, LIMIT);
  localStorage.setItem(KEY, JSON.stringify(list));
};

/** Ortak kullanılan bilgisayarda sonraki kişi önceki kullanıcının izini görmesin */
export const clearRecent = () => localStorage.removeItem(KEY);
