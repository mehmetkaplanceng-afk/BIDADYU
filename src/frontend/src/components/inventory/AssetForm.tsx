import React from 'react';
import { AutoComplete, Button, Form, Input, Select } from 'antd';
import { useData } from '../../hooks/useData';
import { useSave } from '../../hooks/useSave';
import { byName, matches } from '../../lib/format';
import { ASSET_STATUSES, CATEGORIES } from '../../lib/inventory';
import api from '../../services/api';
import type { Asset, AssetInput } from '../../services/types';
import { SidePanel } from '../ui/SidePanel';

interface Props {
  /** null ise kapalı; id yoksa yeni kayıt */
  value: Partial<Asset> | null;
  onClose: () => void;
  onSaved: (id: string) => void;
}

const Fields: React.FC<{ suggestions: (field: 'location' | 'department' | 'assignedTo' | 'supplier') => { value: string }[] }> = ({ suggestions }) => {
  const { computers } = useData();
  const suggest = (field: Parameters<typeof suggestions>[0]) => (
    <AutoComplete options={suggestions(field)} showSearch={{ filterOption: (text, option) => matches(option?.value, text) }} />
  );
  return (
    <>
      <div className="form-half">
        <Form.Item name="category" label="Kategori">
          <Select options={CATEGORIES.map(({ value, label }) => ({ value, label }))} />
        </Form.Item>
        <Form.Item name="status" label="Durum">
          <Select options={ASSET_STATUSES.map(({ value, label }) => ({ value, label }))} />
        </Form.Item>
      </div>
      <Form.Item name="name" label="Marka ve model" rules={[{ required: true, whitespace: true, message: 'Marka ve modeli girin.' }]}>
        <Input placeholder="HP LaserJet Pro M404dn" autoComplete="off" />
      </Form.Item>
      <div className="form-half">
        <Form.Item name="tag" label="Demirbaş no"><Input autoComplete="off" /></Form.Item>
        <Form.Item name="serialNumber" label="Seri no"><Input autoComplete="off" /></Form.Item>
      </div>
      <h3>Nerede, kimde</h3>
      <div className="form-half">
        <Form.Item name="department" label="Birim">{suggest('department')}</Form.Item>
        <Form.Item name="location" label="Yer">{suggest('location')}</Form.Item>
      </div>
      <Form.Item name="assignedTo" label="Zimmetli kişi">{suggest('assignedTo')}</Form.Item>
      <div className="form-half">
        <Form.Item name="ipAddress" label="IP adresi"><Input autoComplete="off" /></Form.Item>
        <Form.Item name="computerId" label="Paneldeki bilgisayar">
          <Select
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="Bağlı değil"
            options={[...(computers.data ?? [])].sort((a, b) => byName(a.hostname, b.hostname)).map((c) => ({ value: c.id, label: c.hostname }))}
          />
        </Form.Item>
      </div>
      <h3>Satın alma</h3>
      <div className="form-half">
        <Form.Item name="purchasedOn" label="Alım tarihi"><Input type="date" /></Form.Item>
        <Form.Item name="warrantyEndsOn" label="Garanti bitişi"><Input type="date" /></Form.Item>
      </div>
      <Form.Item name="supplier" label="Tedarikçi">{suggest('supplier')}</Form.Item>
      <Form.Item name="notes" label="Not"><Input.TextArea autoSize={{ minRows: 2 }} maxLength={2000} /></Form.Item>
    </>
  );
};

export const AssetForm: React.FC<Props> = ({ value, onClose, onSaved }) => {
  const { assets } = useData();
  const { saving, save } = useSave();
  const [form] = Form.useForm<AssetInput>();
  const id = value?.id;

  const suggestions = (field: 'location' | 'department' | 'assignedTo' | 'supplier') =>
    [...new Set((assets.data ?? []).map((a) => a[field]).filter((v): v is string => !!v))].sort(byName).map((v) => ({ value: v }));

  const submit = async (input: AssetInput) => {
    let saved = id;
    const body = { ...input, purchasedOn: input.purchasedOn || null, warrantyEndsOn: input.warrantyEndsOn || null, computerId: input.computerId ?? null };
    const ok = await save(
      async () => {
        if (id) await api.put(`/Assets/${id}`, body);
        else saved = (await api.post('/Assets', body)).data.id;
        await assets.reload();
      },
      id ? 'Demirbaş güncellendi.' : 'Demirbaş eklendi.',
      'Demirbaş kaydedilemedi.',
    );
    if (ok) onSaved(saved!);
  };

  return (
    <SidePanel
      open={!!value}
      width={600}
      title={id ? 'Demirbaşı düzenle' : 'Demirbaş ekle'}
      dirty={() => form.isFieldsTouched()}
      onClose={onClose}
      footer={
        <div className="panel-footer">
          <Button onClick={onClose}>Vazgeç</Button>
          <Button type="primary" loading={saving} onClick={form.submit}>{id ? 'Kaydet' : 'Ekle'}</Button>
        </div>
      }
    >
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        preserve={false}
        initialValues={{ category: 'Printer', status: 'InUse', ...value }}
        onFinish={submit}
      >
        <Fields suggestions={suggestions} />
        <button type="submit" hidden />
      </Form>
    </SidePanel>
  );
};
