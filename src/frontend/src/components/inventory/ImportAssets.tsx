import React, { useState } from 'react';
import { Alert, Button, Modal, Upload } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import { useData } from '../../hooks/useData';
import { useSave } from '../../hooks/useSave';
import { CSV_COLUMNS, readAssets } from '../../lib/assetCsv';
import { downloadCsv } from '../../lib/csv';
import { categoryOf } from '../../lib/inventory';
import api from '../../services/api';
import type { AssetInput } from '../../services/types';

export const ImportAssets: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { assets } = useData();
  const { saving, save } = useSave();
  const [rows, setRows] = useState<AssetInput[] | null>(null);
  const [error, setError] = useState('');

  const read = async (file: File) => {
    setRows(null);
    setError('');
    try {
      setRows(await readAssets(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dosya okunamadı.');
    }
  };

  const submit = async () => {
    const ok = await save(async () => {
      await api.post('/Assets/import', rows);
      await assets.reload();
    }, `${rows!.length} demirbaş eklendi.`, 'Liste eklenemedi.');
    if (ok) onClose();
  };

  const counts = new Map<string, number>();
  rows?.forEach((r) => counts.set(r.category, (counts.get(r.category) ?? 0) + 1));

  return (
    <Modal
      title="Listeden demirbaş ekle"
      open={open}
      okText={rows ? `${rows.length} demirbaşı ekle` : 'Ekle'}
      okButtonProps={{ disabled: !rows }}
      cancelText="Vazgeç"
      confirmLoading={saving}
      destroyOnHidden
      onCancel={onClose}
      onOk={submit}
      afterClose={() => {
        setRows(null);
        setError('');
      }}
    >
      <p>
        Excel listenizi "CSV" olarak kaydedip buraya bırakın. Sütun başlıkları örnek dosyadakiyle aynı olmalı.{' '}
        <Button type="link" className="inline-link" onClick={() => downloadCsv('demirbas-ornek', CSV_COLUMNS, [])}>Örnek dosyayı indir</Button>
      </p>
      <Upload.Dragger
        accept=".csv,text/csv"
        maxCount={1}
        showUploadList={false}
        beforeUpload={(file) => {
          void read(file);
          return false;
        }}
      >
        <div className="drop">
          <InboxOutlined className="drop-icon" />
          <strong>CSV dosyasını seçin veya sürükleyin</strong>
          <span className="cell-sub">En fazla 2000 satır</span>
        </div>
      </Upload.Dragger>
      {error && <Alert className="after-drop" type="error" title={error} />}
      {rows && (
        <Alert
          className="after-drop"
          type="info"
          title={`${rows.length} satır okundu`}
          description={[...counts].map(([category, count]) => `${categoryOf(category).label}: ${count}`).join(', ')}
        />
      )}
    </Modal>
  );
};
