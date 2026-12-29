import React, { useState } from 'react';
import { AutoComplete, Button, Form, Input, InputNumber, Popconfirm, Table } from 'antd';
import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { Empty, Loading, Page } from '../components/Page';
import { Status } from '../components/Status';
import { SidePanel } from '../components/ui/SidePanel';
import { useData } from '../hooks/useData';
import { setRouteParams, useRoute } from '../hooks/useHash';
import { useIsMobile } from '../hooks/useIsMobile';
import { usePermissions } from '../hooks/usePermissions';
import { useSave } from '../hooks/useSave';
import { byName, matches } from '../lib/format';
import { daysLeft, formatDay, licenseProblem } from '../lib/inventory';
import { usePreferences } from '../lib/preferences';
import api from '../services/api';
import type { License } from '../services/types';

const LicenseState: React.FC<{ license: License }> = ({ license }) => {
  const problem = licenseProblem(license);
  if (!problem) return <Status tone="ok">Geçerli</Status>;
  return <Status tone={license.expiresOn && daysLeft(license.expiresOn) < 0 ? 'bad' : 'wait'}>{problem}</Status>;
};

const usage = (l: License) => {
  if (l.used === null) return l.seats === null ? '—' : `${l.seats} adet`;
  return l.seats === null ? `${l.used} bilgisayarda kurulu` : `${l.used} / ${l.seats} kullanılıyor`;
};

export const LicensesPage: React.FC = () => {
  const { licenses, software } = useData();
  const { data, failed, updatedAt, reload } = licenses;
  const { canOperate, canAdminister } = usePermissions();
  const { density } = usePreferences();
  const mobile = useIsMobile();
  const { params } = useRoute();
  const { saving, save } = useSave();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [form] = Form.useForm();

  const all = [...(data ?? [])].sort((a, b) => byName(a.name, b.name));
  const visible = all.filter((l) => matches(l.name, search) || matches(l.vendor, search));
  const opened = all.find((l) => l.id === params.get('ac'));
  const close = () => {
    setAdding(false);
    setRouteParams({ ac: null });
  };

  const submit = async (values: Record<string, unknown>) => {
    const body = { ...values, expiresOn: values.expiresOn || null, seats: values.seats ?? null };
    const ok = await save(
      async () => {
        if (opened) await api.put(`/Licenses/${opened.id}`, body);
        else await api.post('/Licenses', body);
        await reload();
      },
      opened ? 'Lisans güncellendi.' : 'Lisans eklendi.',
      'Lisans kaydedilemedi.',
    );
    if (ok) close();
  };

  const remove = async () => {
    const ok = await save(async () => {
      await api.delete(`/Licenses/${opened!.id}`);
      await reload();
    }, 'Lisans silindi.', 'Lisans silinemedi.');
    if (ok) close();
  };

  return (
    <Page
      title="Lisanslar"
      description="Satın alınan yazılım lisansları, bitiş tarihleri ve kaç bilgisayarda kurulu oldukları"
      failed={failed}
      updatedAt={updatedAt}
      onRetry={reload}
      actions={canOperate && <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>Lisans ekle</Button>}
    >
      {all.length > 8 && (
        <div className="toolbar">
          <Input allowClear className="toolbar-search" prefix={<SearchOutlined />} placeholder="Lisans veya üretici ara" aria-label="Lisans ara" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      )}
      {!data && !failed && <Loading />}
      {data && visible.length === 0 && (
        <div className="card">
          <Empty art={search ? 'search' : 'packages'} action={!search && canOperate && <Button type="primary" onClick={() => setAdding(true)}>Lisans ekle</Button>}>
            {search ? 'Aramayla eşleşen lisans yok.' : 'Henüz lisans eklenmedi.'}
          </Empty>
        </div>
      )}
      {mobile && visible.map((l) => (
        <article key={l.id} className="m-item">
          <button type="button" className="m-item-open" onClick={() => setRouteParams({ ac: l.id }, true)}>
            <span />
            <span>
              <strong>{l.name}</strong>
              <small>{usage(l)}</small>
              <small>{l.expiresOn ? `Bitiş ${formatDay(l.expiresOn)}` : 'Süresiz'}</small>
            </span>
            <LicenseState license={l} />
          </button>
        </article>
      ))}
      {!mobile && visible.length > 0 && (
        <Table<License>
          className="card-table"
          scroll={{ x: 860 }}
          size={density === 'compact' ? 'small' : 'middle'}
          rowKey="id"
          sticky
          dataSource={visible}
          pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }}
          columns={[
            {
              title: 'Lisans',
              sorter: (a, b) => byName(a.name, b.name),
              render: (_, l) => (
                <>
                  <button type="button" className="link-button cell-main" onClick={() => setRouteParams({ ac: l.id }, true)}>{l.name}</button>
                  {l.vendor && <span className="cell-sub">{l.vendor}</span>}
                </>
              ),
            },
            { title: 'Kullanım', width: 210, render: (_, l) => usage(l) },
            {
              title: 'Bitiş tarihi',
              width: 150,
              sorter: (a, b) => (a.expiresOn ?? '9').localeCompare(b.expiresOn ?? '9'),
              render: (_, l) => formatDay(l.expiresOn) ?? 'Süresiz',
            },
            { title: 'Durum', width: 270, render: (_, l) => <LicenseState license={l} /> },
          ]}
        />
      )}

      <SidePanel
        open={adding || !!opened}
        width={520}
        title={opened ? opened.name : 'Lisans ekle'}
        dirty={() => form.isFieldsTouched()}
        onClose={close}
        footer={
          canOperate && (
            <div className="panel-footer">
              {opened && canAdminister && (
                <Popconfirm title="Lisans silinsin mi?" okText="Sil" okButtonProps={{ danger: true }} cancelText="Vazgeç" onConfirm={remove}>
                  <Button danger>Sil</Button>
                </Popconfirm>
              )}
              <Button onClick={close}>Vazgeç</Button>
              <Button type="primary" loading={saving} onClick={form.submit}>{opened ? 'Kaydet' : 'Ekle'}</Button>
            </div>
          )
        }
      >
        <Form
          key={opened?.id ?? 'yeni'}
          form={form}
          layout="vertical"
          requiredMark={false}
          preserve={false}
          disabled={!canOperate}
          initialValues={opened}
          onFinish={submit}
        >
          <Form.Item name="name" label="Ad" rules={[{ required: true, whitespace: true, message: 'Lisansın adını girin.' }]}>
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item name="vendor" label="Üretici veya satıcı"><Input autoComplete="off" /></Form.Item>
          <div className="form-half">
            <Form.Item name="seats" label="Lisans adedi"><InputNumber min={1} max={1000000} precision={0} style={{ width: '100%' }} placeholder="Sınırsız" /></Form.Item>
            <Form.Item name="expiresOn" label="Bitiş tarihi" extra="Süresizse boş bırakın."><Input type="date" /></Form.Item>
          </div>
          <Form.Item
            name="installedName"
            label="Kurulu programlardaki adı"
            extra="Adında bu metin geçen programın kaç bilgisayarda kurulu olduğu sayılır. Boş bırakılırsa sayılmaz."
            rules={[{ min: 3, message: 'En az 3 karakter girin.' }]}
          >
            <AutoComplete
              options={(software.data ?? []).map((s) => ({ value: s.name }))}
              showSearch={{ filterOption: (text, option) => matches(option?.value, text) }}
            />
          </Form.Item>
          <Form.Item name="notes" label="Not" extra="Lisans anahtarını buraya yazmayın, notları herkes görür.">
            <Input.TextArea autoSize={{ minRows: 2 }} maxLength={2000} />
          </Form.Item>
          <button type="submit" hidden />
        </Form>
      </SidePanel>
    </Page>
  );
};
