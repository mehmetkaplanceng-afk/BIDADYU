import type { Computer, Ticket } from '../services/types';
import { plainText } from './format';

export const TICKET_STATUSES: { value: Ticket['status']; label: string }[] = [
  { value: 'Pending', label: 'Bekliyor' },
  { value: 'InProgress', label: 'İlgileniliyor' },
  { value: 'Completed', label: 'Tamamlandı' },
];

export const PRIORITIES: { value: Ticket['priority']; label: string }[] = [
  { value: 'Urgent', label: 'Acil' },
  { value: 'High', label: 'Yüksek' },
  { value: 'Normal', label: 'Normal' },
  { value: 'Low', label: 'Düşük' },
];

/** Küçük olan önce gelir */
export const priorityRank = (t: Ticket) => PRIORITIES.findIndex((p) => p.value === t.priority);

/** Anahtarlar sunucudaki TicketCategories ve agent ile aynıdır. */
export const TICKET_CATEGORIES = [
  { value: 'Network', label: 'Ağ ve internet' },
  { value: 'Hardware', label: 'Bilgisayar donanımı' },
  { value: 'Printer', label: 'Yazıcı' },
  { value: 'Software', label: 'Program ve Windows' },
  { value: 'Account', label: 'Hesap ve e-posta' },
  { value: 'Other', label: 'Diğer' },
];

export const categoryLabel = (value: string | null) => TICKET_CATEGORIES.find((c) => c.value === value)?.label;

/** Agent program taleplerini Info, arızaları Warning türünde kaydeder. */
export const ticketKind = (t: Ticket) => {
  if (t.type === 'Info') return 'Program talebi';
  const category = categoryLabel(t.category);
  return category ? `Arıza: ${category}` : 'Arıza kaydı';
};

/** Bilgisayar silinmişse adı başlıktan okunur ("Arıza kaydı: LAB1-01"). */
export const ticketHost = (t: Ticket, computers: Computer[]) =>
  computers.find((c) => c.id.toLowerCase() === t.entityId?.toLowerCase())?.hostname ??
  plainText(t.title).split(': ')[1] ??
  null;
