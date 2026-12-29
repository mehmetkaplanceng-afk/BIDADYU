import React, { useEffect, useState } from 'react';
import { Button, Input, Popconfirm, Tabs } from 'antd';
import { DesktopOutlined, EditOutlined } from '@ant-design/icons';
import { useData } from '../../hooks/useData';
import { usePermissions } from '../../hooks/usePermissions';
import { useResource } from '../../hooks/useResource';
import { useSave } from '../../hooks/useSave';
import { categoryOf, daysLeft, endText, formatDay, isSoon } from '../../lib/inventory';
import { addRecent } from '../../lib/recent';
import api from '../../services/api';
import type { Asset, AssetEvent } from '../../services/types';
import { LoadError, Loading } from '../Page';
import { AssetStatus, Status } from '../Status';
import { SidePanel } from '../ui/SidePanel';
import { CopyText } from '../ui/bits';
import { Timeline } from './Timeline';

const History: React.FC<{ asset: Asset }> = ({ asset }) => {
  const { canOperate } = usePermissions();
  const { data, failed, reload } = useResource<AssetEvent[]>(`/Assets/${asset.id}/events`, 30_000);
  const { saving, save } = useSave();
  const [text, setText] = useState('');

  const add = async (isMaintenance: boolean) => {
    const ok = await save(
      () => api.post(`/Assets/${asset.id}/events`, { text, isMaintenance }),
      isMaintenance ? 'Bakım kaydı eklendi.' : 'Not eklendi.',
      'Kayıt eklenemedi.',
    );
    if (!ok) return;
    setText('');
    await reload();
  };

  return (
    <>
      {canOperate && (
        <div className="note-form">
          <Input.TextArea
            aria-label="Bakım kaydı veya not"
            placeholder="Yapılan bakım, değişen parça veya not"
            autoSize={{ minRows: 2, maxRows: 8 }}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="row-actions">
            <Button type="primary" disabled={!text.trim() || saving} onClick={() => add(true)}>Bakım kaydı ekle</Button>
            <Button disabled={!text.trim() || saving} onClick={() => add(false)}>Not ekle</Button>
          </div>
        </div>
      )}
      {failed && <LoadError onRetry={reload} />}
      {!data && !failed && <Loading rows={3} />}
      {data && (
        <Timeline
          items={data.map((e) => ({
            ...e,
            label: e.kind === 'Maintenance' ? 'Bakım' : undefined,
            quiet: e.kind === 'Created' || e.kind === 'Changed',
          }))}
        />
      )}
    </>
  );
};

interface Props {
  asset: Asset | undefined;
  onEdit: (asset: Asset) => void;
  onClose: () => void;
}

export const AssetPanel: React.FC<Props> = ({ asset, onEdit, onClose }) => {
  const { assets } = useData();
  const { canOperate, canAdminister } = usePermissions();
  const { save } = useSave();
  const id = asset?.id;
  const title = asset?.name;

  useEffect(() => {
    if (id && title) addRecent({ title, href: `#envanter?ac=${id}` });
  }, [id, title]);

  const remove = async () => {
    const ok = await save(async () => {
      await api.delete(`/Assets/${id}`);
      await assets.reload();
    }, 'Demirbaş silindi.', 'Demirbaş silinemedi.');
    if (ok) onClose();
  };

  return (
    <SidePanel
      open={!!asset}
      onClose={onClose}
      expandable
      title={title}
      footer={
        asset &&
        canOperate && (
          <div className="panel-footer">
            {canAdminister && (
              <Popconfirm
                title="Demirbaş silinsin mi?"
                description="Geçmişi de silinir. Kullanımdan kalkan cihaz için durumu Hurda yapmanız yeterli."
                okText="Sil"
                okButtonProps={{ danger: true }}
                cancelText="Vazgeç"
                onConfirm={remove}
              >
                <Button danger>Sil</Button>
              </Popconfirm>
            )}
            <Button type="primary" icon={<EditOutlined />} onClick={() => onEdit(asset)}>Düzenle</Button>
          </div>
        )
      }
    >
      {asset && (
        <>
          <div className="software-hero">
            <span className="choice-icon">{categoryOf(asset.category).icon}</span>
            <div>
              <strong>{categoryOf(asset.category).label}</strong>
              <AssetStatus status={asset.status} />
            </div>
          </div>
          <Tabs
            key={asset.id}
            items={[
              {
                key: 'bilgi',
                label: 'Bilgiler',
                children: (
                  <>
                    <dl className="facts">
                      <dt>Demirbaş no</dt>
                      <dd><CopyText value={asset.tag} /></dd>
                      <dt>Seri no</dt>
                      <dd><CopyText value={asset.serialNumber} /></dd>
                      <dt>Zimmetli kişi</dt>
                      <dd>{asset.assignedTo ?? 'Zimmetli değil'}</dd>
                      <dt>Birim</dt>
                      <dd>{asset.department ?? '—'}</dd>
                      <dt>Yer</dt>
                      <dd>{asset.location ?? '—'}</dd>
                      <dt>IP adresi</dt>
                      <dd><CopyText value={asset.ipAddress} /></dd>
                      <dt>Alım tarihi</dt>
                      <dd>{formatDay(asset.purchasedOn) ?? '—'}</dd>
                      <dt>Garanti bitişi</dt>
                      <dd>
                        {formatDay(asset.warrantyEndsOn) ?? '—'}{' '}
                        {asset.warrantyEndsOn && (
                          <Status tone={isSoon(asset.warrantyEndsOn) ? 'wait' : daysLeft(asset.warrantyEndsOn) < 0 ? 'idle' : 'ok'}>
                            {endText(asset.warrantyEndsOn)}
                          </Status>
                        )}
                      </dd>
                      <dt>Tedarikçi</dt>
                      <dd>{asset.supplier ?? '—'}</dd>
                      {asset.notes && (
                        <>
                          <dt>Not</dt>
                          <dd className="pre-line">{asset.notes}</dd>
                        </>
                      )}
                    </dl>
                    {asset.computerId && asset.hostname && (
                      <Button icon={<DesktopOutlined />} href={`#bilgisayarlar?ac=${asset.computerId}`}>{asset.hostname} bilgisayarını aç</Button>
                    )}
                  </>
                ),
              },
              { key: 'gecmis', label: 'Geçmiş ve bakım', children: <History asset={asset} /> },
            ]}
          />
        </>
      )}
    </SidePanel>
  );
};
