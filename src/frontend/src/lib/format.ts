/** Backend tarihleri UTC'dir ama sonunda "Z" olmadan gelebilir. */
export const parseUtc = (value: string) =>
  new Date(/(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}Z`);

export const formatDateTime = (value: string) =>
  parseUtc(value).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });

export const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export const timeAgo = (value: string) => {
  const seconds = Math.floor((Date.now() - parseUtc(value).getTime()) / 1000);
  const minutes = Math.floor(seconds / 60);
  // Bilgisayar 35 saniye sonra çevrimdışı sayılır; "az önce" yazmak onunla çelişirdi
  if (seconds < 30) return 'az önce';
  if (minutes < 1) return `${seconds} sn önce`;
  if (minutes < 60) return `${minutes} dk önce`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} sa önce`;
  return parseUtc(value).toLocaleDateString('tr-TR', { dateStyle: 'medium' });
};

export const formatSize = (bytes: number) => {
  const mb = bytes / 1024 / 1024;
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const [value, unit] = mb >= 1024 ? [mb / 1024, 'GB'] : [mb, 'MB'];
  return `${value.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} ${unit}`;
};

/** Windows 11 de kendini 10.0 olarak bildirir; ayrımı derleme numarası verir. */
export const formatOs = (value: string | null) => {
  const build = Number(/NT 10\.0\.(\d+)/.exec(value ?? '')?.[1]);
  if (!build) {
    const old = /NT 6\.([123])/.exec(value ?? '')?.[1];
    return old ? `Windows ${{ 1: "7", 2: "8", 3: "8.1" }[old]}` : (value ?? '—');
  }
  return `Windows ${build >= 22000 ? 11 : 10}`;
};

/** Eski agent sürümleri ve eski kayıtlar metinlere emoji ekliyor. */
export const plainText = (value: string | null | undefined) =>
  (value ?? '').replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').trim();

export const byName = (a: string, b: string) => a.localeCompare(b, 'tr', { numeric: true });

export const matches = (text: string | null | undefined, query: string) =>
  (text ?? '').toLocaleLowerCase('tr').includes(query.trim().toLocaleLowerCase('tr'));
