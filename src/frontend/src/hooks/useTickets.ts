import { useMemo, useState } from 'react';
import { message } from 'antd';
import api, { errorText } from '../services/api';
import type { Ticket } from '../services/types';
import { useResource } from './useResource';

const PAGE = 200;

interface Response {
  notifications: Ticket[];
  counts: { pending: number; inProgress: number; completed: number };
}

export const useTickets = () => {
  const [take, setTake] = useState(PAGE);
  const { data, failed, updatedAt, reload } = useResource<Response>(`/Notifications?take=${take}`, 10_000);
  // Sunucu yanıtlayana kadar kart yeni sütununda görünür; hata olursa eski yerine döner
  const [moving, setMoving] = useState<Record<string, Ticket['status']>>({});

  return useMemo(() => {
    const all = data?.notifications.map((t) => (moving[t.id] ? { ...t, status: moving[t.id] } : t)) ?? [];
    const counts: Record<Ticket['status'], number> = {
      Pending: data?.counts.pending ?? 0,
      InProgress: data?.counts.inProgress ?? 0,
      Completed: data?.counts.completed ?? 0,
    };
    const total = counts.Pending + counts.InProgress + counts.Completed;
    return {
      /** İlk yanıt gelene kadar null */
      all: data ? all : null,
      counts,
      waiting: counts.Pending,
      loading: !data && !failed,
      failed,
      updatedAt,
      reload,
      /** Yüklenmemiş eski talep sayısı */
      remaining: Math.max(0, total - all.length),
      loadMore: () => setTake((n) => Math.min(1000, n + PAGE)),
      setStatus: async (ticket: Ticket, status: Ticket['status']) => {
        setMoving((m) => ({ ...m, [ticket.id]: status }));
        try {
          await api.put(`/Notifications/${ticket.id}/status`, { status });
          await reload();
          return true;
        } catch (err) {
          message.error(errorText(err, 'Talebin durumu değiştirilemedi.'));
          return false;
        } finally {
          setMoving(({ [ticket.id]: _, ...rest }) => rest);
        }
      },
      /** Verilmeyen alan olduğu gibi kalır */
      update: async (ticket: Ticket, changes: Partial<Pick<Ticket, 'priority' | 'assignedToId' | 'category'>>) => {
        try {
          await api.put(`/Notifications/${ticket.id}`, { priority: ticket.priority, assignedToId: ticket.assignedToId, category: ticket.category, ...changes });
          await reload();
          return true;
        } catch (err) {
          message.error(errorText(err, 'Talep güncellenemedi.'));
          return false;
        }
      },
      remove: async (ticket: Ticket) => {
        try {
          await api.delete(`/Notifications/${ticket.id}`);
          message.success('Talep silindi.');
          await reload();
          return true;
        } catch (err) {
          message.error(errorText(err, 'Talep silinemedi.'));
          return false;
        }
      },
    };
  }, [data, failed, updatedAt, reload, moving]);
};

export type TicketActions = ReturnType<typeof useTickets>;
