import type { Computer, Ticket } from '../services/types';
import { plainText } from './format';

export const TICKET_STATUSES: { value: Ticket['status']; label: string }[] = [
  { value: 'Pending', label: 'Bekliyor' },
  { value: 'InProgress', label: 'İlgileniliyor' },
  { value: 'Completed', label: 'Tamamlandı' },
];

/** Agent program taleplerini Info, arızaları Warning türünde kaydeder. */
export const ticketKind = (t: Ticket) => (t.type === 'Info' ? 'Program talebi' : 'Arıza kaydı');

/** Bilgisayar silinmişse adı başlıktan okunur ("Arıza kaydı: LAB1-01"). */
export const ticketHost = (t: Ticket, computers: Computer[]) =>
  computers.find((c) => c.id.toLowerCase() === t.entityId?.toLowerCase())?.hostname ??
  plainText(t.title).split(': ')[1] ??
  null;
