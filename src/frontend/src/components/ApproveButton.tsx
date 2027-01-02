import React from 'react';
import { Button, Popconfirm, message } from 'antd';
import { usePermissions } from '../hooks/usePermissions';
import api, { errorText } from '../services/api';
import type { Computer } from '../services/types';

/** Yalnızca agent'ı olan ve onay bekleyen kayıtlarda görünür. */
export const ApproveButton: React.FC<{ computer: Computer; onDone: () => Promise<void> }> = ({
  computer,
  onDone,
}) => {
  const { canOperate } = usePermissions();
  if (!canOperate || computer.status !== 'Pending' || !computer.agentId) return null;

  const approve = async () => {
    try {
      await api.post(`/Computers/approve-agent/${computer.id}`);
      message.success(`${computer.hostname} onaylandı.`);
      await onDone();
    } catch (err) {
      message.error(errorText(err, 'Bilgisayar onaylanamadı.'));
    }
  };

  return (
    <Popconfirm
      title={`${computer.hostname} onaylansın mı?`}
      description={
        <>
          IP {computer.ipAddress ?? '—'}, MAC {computer.macAddress ?? '—'}
          {computer.sameName && (
            <p className="approve-note">
              {computer.sameName === 'Online'
                ? 'Aynı adla onaylı bir bilgisayar şu an bağlı. Bu kaydı tanımıyorsanız onaylamayın.'
                : 'Aynı adla onaylı bir kayıt var ama bağlı değil. Onaylarsanız bu bilgisayar onun yerine geçer, geçmişi korunur.'}
            </p>
          )}
        </>
      }
      okText="Onayla"
      cancelText="Vazgeç"
      onConfirm={approve}
    >
      <Button type="primary">
        Onayla
      </Button>
    </Popconfirm>
  );
};
