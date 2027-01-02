import React, { useState } from 'react';
import { Button, Input, Select } from 'antd';
import { useData } from '../../hooks/useData';
import { usePermissions } from '../../hooks/usePermissions';
import { useResource } from '../../hooks/useResource';
import { useSave } from '../../hooks/useSave';
import { PRIORITIES, TICKET_CATEGORIES, categoryLabel } from '../../lib/tickets';
import api from '../../services/api';
import type { Assignee, Ticket, TicketComment } from '../../services/types';
import { LoadError, Loading } from '../Page';
import { CopyText } from '../ui/bits';
import { Timeline } from '../inventory/Timeline';

/** Arıza türü, öncelik, sorumlu ve notlar */
export const TicketDetails: React.FC<{ ticket: Ticket }> = ({ ticket }) => {
  const { tickets } = useData();
  const { canOperate } = usePermissions();
  const assignees = useResource<Assignee[]>(canOperate ? '/Notifications/assignees' : null);
  const comments = useResource<TicketComment[]>(`/Notifications/${ticket.id}/comments`, 15_000);
  const { saving, save } = useSave();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const me = assignees.data?.find((a) => a.isMe);

  const update = async (changes: Parameters<typeof tickets.update>[1]) => {
    setBusy(true);
    await tickets.update(ticket, changes);
    await comments.reload();
    setBusy(false);
  };

  const add = async () => {
    if (!(await save(() => api.post(`/Notifications/${ticket.id}/comments`, { text }), 'Not eklendi.', 'Not eklenemedi.'))) return;
    setText('');
    await Promise.all([comments.reload(), tickets.reload()]);
  };

  return (
    <>
      <dl className="facts">
        {ticket.reporterName && (<><dt>Bildiren</dt><dd>{ticket.reporterName}</dd></>)}
        {ticket.reporterContact && (<><dt>Oda veya telefon</dt><dd><CopyText value={ticket.reporterContact} /></dd></>)}
        {ticket.type !== 'Info' && (
          <>
            <dt>Arıza türü</dt>
            <dd>
              {canOperate ? (
                <Select
                  aria-label="Arıza türü"
                  style={{ width: 200 }}
                  placeholder="Belirtilmedi"
                  disabled={busy}
                  value={ticket.category ?? undefined}
                  options={TICKET_CATEGORIES}
                  onChange={(category) => update({ category })}
                />
              ) : (
                (categoryLabel(ticket.category) ?? 'Belirtilmedi')
              )}
            </dd>
          </>
        )}
        <dt>Öncelik</dt>
        <dd>
          {canOperate ? (
            <Select
              aria-label="Öncelik"
              style={{ width: 150 }}
              disabled={busy}
              value={ticket.priority}
              options={PRIORITIES}
              onChange={(priority) => update({ priority })}
            />
          ) : (
            PRIORITIES.find((p) => p.value === ticket.priority)?.label
          )}
        </dd>
        <dt>Sorumlu</dt>
        <dd>
          {canOperate ? (
            <span className="row-actions">
              <Select
                allowClear
                showSearch={{ optionFilterProp: 'label' }}
                aria-label="Sorumlu"
                style={{ width: 200 }}
                placeholder="Atanmadı"
                disabled={busy}
                loading={!assignees.data && !assignees.failed}
                value={ticket.assignedToId ?? undefined}
                options={
                  assignees.data?.map((a) => ({ value: a.id, label: a.name })) ??
                  (ticket.assignedToId ? [{ value: ticket.assignedToId, label: ticket.assignedTo ?? '' }] : [])
                }
                onChange={(value) => update({ assignedToId: value ?? null })}
              />
              {me && !ticket.assignedToMe && <Button disabled={busy} onClick={() => update({ assignedToId: me.id })}>Üzerime al</Button>}
            </span>
          ) : (
            (ticket.assignedTo ?? 'Atanmadı')
          )}
        </dd>
      </dl>
      <h3>Notlar ve geçmiş</h3>
      {canOperate && (
        <div className="note-form">
          <Input.TextArea
            aria-label="Not"
            placeholder="Yapılan işlemi yazın. Notları yalnızca panel kullanıcıları görür."
            autoSize={{ minRows: 2, maxRows: 8 }}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button type="primary" loading={saving} disabled={!text.trim()} onClick={add}>Not ekle</Button>
        </div>
      )}
      {comments.failed && <LoadError onRetry={comments.reload} />}
      {!comments.data && !comments.failed && <Loading rows={2} />}
      {comments.data?.length === 0 && <p className="board-none">Henüz not yok.</p>}
      {comments.data && <Timeline items={[...comments.data].reverse().map((c) => ({ ...c, quiet: c.isSystem }))} />}
    </>
  );
};
