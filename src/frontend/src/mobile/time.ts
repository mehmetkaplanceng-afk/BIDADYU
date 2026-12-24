/** Backend tarihleri UTC'dir ama sonunda "Z" olmadan gelebilir. */
export const parseUtc = (value: string) =>
  new Date(/(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}Z`);

export const timeAgo = (value: string) => {
  const minutes = Math.floor((Date.now() - parseUtc(value).getTime()) / 60_000);
  if (minutes < 1) return 'az önce';
  if (minutes < 60) return `${minutes} dk önce`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} sa önce`;
  return parseUtc(value).toLocaleDateString('tr-TR');
};
