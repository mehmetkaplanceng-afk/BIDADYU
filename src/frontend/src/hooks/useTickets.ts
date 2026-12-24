import { message } from 'antd';
import api, { errorText } from '../services/api';
import type { Ticket } from '../services/types';
import { useResource } from './useResource';

export const useTickets = () => {
  const { data, failed, reload } = useResource<{ notifications: Ticket[] }>('/Notifications', 10_000);
  const all = data?.notifications ?? [];

  return {
    open: all.filter((t) => t.status !== 'Completed'),
    done: all.filter((t) => t.status === 'Completed'),
    waiting: all.filter((t) => t.status === 'Pending').length,
    loading: !data && !failed,
    failed,
    setStatus: async (ticket: Ticket, status: Ticket['status']) => {
      try {
        await api.put(`/Notifications/${ticket.id}/status`, { status });
        await reload();
      } catch (err) {
        message.error(errorText(err, 'Talebin durumu değiştirilemedi.'));
      }
    },
    remove: async (ticket: Ticket) => {
      try {
        await api.delete(`/Notifications/${ticket.id}`);
        await reload();
      } catch (err) {
        message.error(errorText(err, 'Talep silinemedi.'));
      }
    },
  };
};

export type TicketActions = ReturnType<typeof useTickets>;
