import React, { useState } from 'react';
import { Button, Form, Input, InputNumber, Modal, Popconfirm, Segmented, Table } from 'antd';
import { EditOutlined, MinusOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { Empty, LoadError, Loading, Page } from '../components/Page';
import { Status } from '../components/Status';
import { Timeline } from '../components/inventory/Timeline';
import { SidePanel } from '../components/ui/SidePanel';
import { useData } from '../hooks/useData';
import { setRouteParams, useRoute } from '../hooks/useHash';
import { useIsMobile } from '../hooks/useIsMobile';
import { usePermissions } from '../hooks/usePermissions';
import { useResource } from '../hooks/useResource';
import { useSave } from '../hooks/useSave';
import { byName, matches } from '../lib/format';
import { isLow } from '../lib/inventory';
import { usePreferences } from '../lib/preferences';
import api from '../services/api';
import type { StockItem, StockMovement } from '../services/types';

const Level: React.FC<{ item: StockItem }> = ({ item }) => {
  if (item.quantity === 0) return <Status tone="bad">Bitti</Status>;
  return isLow(item) ? <Status tone="wait">Azaldı</Status> : <Status tone="ok">Yeterli</Status>;
};

const Movements: React.FC<{ item: StockItem }> = ({ item }) => {
  // Miktar değişince adres de değişir, liste yeniden yüklenir
  const { data, failed, reload } = useResource<StockMovement[]>(`/Stock/${item.id}/movements?miktar=${item.quantity}`);
  if (failed) return <LoadError onRetry={reload} />;
  if (!data) return <Loading rows={3} />;
  if (data.length === 0) return <Empty>Henüz giriş veya çıkış yok.</Empty>;
  return (
    <Timeline
      items={data.map((m) => ({
        id: m.id, userName: m.userName, createdAt: m.createdAt, text: m.reason ?? '',
        label: `${m.change > 0 ? `${m.change} ${item.unit} girdi` : `${-m.change} ${item.unit} çıktı`}`,
      }))}
    />
  );
};

export const StockPage: React.FC = () => {
  const { stock } = useData();
  const { data, failed, updatedAt, reload } = stock;
  const { canOperate, canAdminister } = usePermissions();
  const { density } = usePreferences();
  const mobile = useIsMobile();
  const { params } = useRoute();
  const { saving, save } = useSave();
  const search = params.get('ara') ?? '';
  const onlyLow = params.get('durum') === 'az';
  const [editing, setEditing] = useState<StockItem | 'new' | null>(null);
  const [moving, setMoving] = useState<{ item: StockItem; out: boolean } | null>(null);
  const [form] = Form.useForm();
  const [moveForm] = Form.useForm();

  const all = [...(data ?? [])].sort((a, b) => byName(a.name, b.name));
  const visible = all.filter((s) => (!onlyLow || isLow(s) || s.quantity === 0) && (matches(s.name, search) || matches(s.usedWith, search)));
  const opened = all.find((s) => s.id === params.get('ac'));
  const close = () => setRouteParams({ ac: null });

  const submit = async (values: Record<string, unknown>) => {
    const ok = await save(
      async () => {
        if (editing === 'new') await api.post('/Stock', values);
        else await api.put(`/Stock/${(editing as StockItem).id}`, values);
        await reload();
      },
      editing === 'new' ? 'Malzeme eklendi.' : 'Malzeme güncellendi.',
      'Malzeme kaydedilemedi.',
    );
    if (ok) setEditing(null);
  };

  const move = async ({ amount, reason }: { amount: number; reason?: string }) => {
    const { item, out } = moving!;
    const ok = await save(
      async () => {
        await api.post(`/Stock/${item.id}/movements`, { change: out ? -amount : amount, reason });
        await reload();
      },
      out ? 'Stoktan düşüldü.' : 'Stoğa eklendi.',
      'Stok güncellenemedi.',
    );
    if (ok) setMoving(null);
  };

  const remove = async () => {
    const ok = await save(async () => {
      await api.delete(`/Stock/${opened!.id}`);
      await reload();
    }, 'Malzeme silindi.', 'Malzeme silinemedi.');
    if (ok) close();
  };

  const moveButtons = (s: StockItem) => (
    <span className="row-actions row-actions-end row-actions-line">
      <Button icon={<MinusOutlined />} disabled={s.quantity === 0} onClick={() => setMoving({ item: s, out: true })}>Çıkış</Button>
      <Button icon={<PlusOutlined />} onClick={() => setMoving({ item: s, out: false })}>Giriş</Button>
    </span>
  );

  return (
    <Page
      title="Sarf malzemeler"
      description="Toner, kablo, disk gibi adetle tutulan malzemeler. Alt sınıra inen malzeme bildirilir."
      failed={failed}
      updatedAt={updatedAt}
      onRetry={reload}
      actions={canOperate && <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing('new')}>Malzeme ekle</Button>}
    >
      {all.length > 0 && (
        <div className="toolbar">
          <Input
            allowClear
            className="toolbar-search"
            prefix={<SearchOutlined />}
            placeholder="Malzeme veya cihaz ara"
            aria-label="Malzeme ara"
            value={search}
            onChange={(e) => setRouteParams({ ara: e.target.value || null })}
          />
          <Segmented
            aria-label="Duruma göre süz"
            value={onlyLow ? 'az' : ''}
            onChange={(value) => setRouteParams({ durum: value || null })}
            options={[
              { value: '', label: `Tümü (${all.length})` },
              { value: 'az', label: `Azalan ve biten (${all.filter((s) => isLow(s) || s.quantity === 0).length})` },
            ]}
          />
        </div>
      )}
      {!data && !failed && <Loading />}
      {data && visible.length === 0 && (
        <div className="card">
          {all.length === 0 ? (
            <Empty art="packages" action={canOperate && <Button type="primary" onClick={() => setEditing('new')}>Malzeme ekle</Button>}>
              Henüz malzeme eklenmedi.
            </Empty>
          ) : (
            <Empty art={onlyLow && !search ? 'done' : 'search'} action={<Button onClick={() => setRouteParams({ ara: null, durum: null })}>Tümünü göster</Button>}>
              {onlyLow && !search ? 'Azalan malzeme yok.' : 'Aramayla eşleşen malzeme yok.'}
            </Empty>
          )}
        </div>
      )}

      {mobile && visible.map((s) => (
        <article key={s.id} className="m-item">
          <button type="button" className="m-item-open" onClick={() => setRouteParams({ ac: s.id }, true)}>
            <span />
            <span>
              <strong>{s.name}</strong>
              <small>{s.quantity} {s.unit}{s.minQuantity > 0 && `, alt sınır ${s.minQuantity}`}</small>
            </span>
            <Level item={s} />
          </button>
          {canOperate && moveButtons(s)}
        </article>
      ))}

      {!mobile && visible.length > 0 && (
        <Table<StockItem>
          className="card-table"
          scroll={{ x: 820 }}
          size={density === 'compact' ? 'small' : 'middle'}
          rowKey="id"
          sticky
          dataSource={visible}
          pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }}
          columns={[
            {
              title: 'Malzeme',
              sorter: (a, b) => byName(a.name, b.name),
              render: (_, s) => (
                <>
                  <button type="button" className="link-button cell-main" onClick={() => setRouteParams({ ac: s.id }, true)}>{s.name}</button>
                  {s.usedWith && <span className="cell-sub wrap">{s.usedWith}</span>}
                </>
              ),
            },
            {
              title: 'Stokta',
              width: 130,
              sorter: (a, b) => a.quantity - b.quantity,
              render: (_, s) => <><strong className="num">{s.quantity}</strong> {s.unit}</>,
            },
            { title: 'Alt sınır', width: 110, render: (_, s) => <span className="num">{s.minQuantity || '—'}</span> },
            { title: 'Yer', width: 150, render: (_, s) => s.location ?? '—' },
            { title: 'Durum', width: 120, render: (_, s) => <Level item={s} /> },
            ...(canOperate ? [{ width: 210, align: 'right' as const, render: (_: unknown, s: StockItem) => moveButtons(s) }] : []),
          ]}
        />
      )}

      <SidePanel
        open={!!opened}
        onClose={close}
        title={opened?.name}
        width={520}
        footer={
          opened &&
          canOperate && (
            <div className="panel-footer">
              {canAdminister && (
                <Popconfirm title="Malzeme silinsin mi?" description="Giriş ve çıkış geçmişi de silinir." okText="Sil" okButtonProps={{ danger: true }} cancelText="Vazgeç" onConfirm={remove}>
                  <Button danger>Sil</Button>
                </Popconfirm>
              )}
              <Button icon={<EditOutlined />} onClick={() => setEditing(opened)}>Düzenle</Button>
              {moveButtons(opened)}
            </div>
          )
        }
      >
        {opened && (
          <>
            <dl className="facts">
              <dt>Stokta</dt>
              <dd>{opened.quantity} {opened.unit} <Level item={opened} /></dd>
              <dt>Alt sınır</dt>
              <dd>{opened.minQuantity || 'Belirlenmedi'}</dd>
              <dt>Kullanıldığı cihaz</dt>
              <dd>{opened.usedWith ?? '—'}</dd>
              <dt>Yer</dt>
              <dd>{opened.location ?? '—'}</dd>
            </dl>
            <h3>Giriş ve çıkışlar</h3>
            <Movements item={opened} />
          </>
        )}
      </SidePanel>

      <Modal
        title={editing === 'new' ? 'Malzeme ekle' : 'Malzemeyi düzenle'}
        open={editing !== null}
        okText={editing === 'new' ? 'Ekle' : 'Kaydet'}
        cancelText="Vazgeç"
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => setEditing(null)}
        onOk={form.submit}
      >
        <Form
          form={form}
          layout="vertical"
          preserve={false}
          requiredMark={false}
          initialValues={editing && editing !== 'new' ? editing : { unit: 'adet', quantity: 0, minQuantity: 1 }}
          onFinish={submit}
        >
          <Form.Item name="name" label="Ad" rules={[{ required: true, whitespace: true, message: 'Malzemenin adını girin.' }]}>
            <Input placeholder="HP 59A siyah toner" autoFocus autoComplete="off" />
          </Form.Item>
          <div className="form-half">
            {editing === 'new' && (
              <Form.Item name="quantity" label="Şu anki miktar"><InputNumber min={0} max={1000000} precision={0} style={{ width: '100%' }} /></Form.Item>
            )}
            <Form.Item name="minQuantity" label="Alt sınır" extra="Stok buna inince bildirilir."><InputNumber min={0} max={1000000} precision={0} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="unit" label="Birim"><Input placeholder="adet, metre, kutu" /></Form.Item>
            <Form.Item name="location" label="Yer"><Input placeholder="Depo, 2. raf" /></Form.Item>
          </div>
          <Form.Item name="usedWith" label="Kullanıldığı cihaz"><Input placeholder="LaserJet Pro M404" /></Form.Item>
          <button type="submit" hidden />
        </Form>
      </Modal>

      <Modal
        title={moving && `${moving.item.name}: ${moving.out ? 'çıkış' : 'giriş'}`}
        open={!!moving}
        okText={moving?.out ? 'Stoktan düş' : 'Stoğa ekle'}
        cancelText="Vazgeç"
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => setMoving(null)}
        onOk={moveForm.submit}
      >
        <Form form={moveForm} layout="vertical" preserve={false} requiredMark={false} initialValues={{ amount: 1 }} onFinish={move}>
          <Form.Item
            name="amount"
            label={`Miktar (${moving?.item.unit ?? ''})`}
            extra={`Şu an stokta ${moving?.item.quantity ?? 0} ${moving?.item.unit ?? ''} var.`}
            rules={[{ required: true, message: 'Miktarı girin.' }]}
          >
            <InputNumber min={1} max={moving?.out ? moving.item.quantity : 1000000} precision={0} autoFocus style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="reason" label={moving?.out ? 'Nereye verildi' : 'Açıklama'}>
            <Input placeholder={moving?.out ? 'Öğrenci İşleri yazıcısı' : 'Fatura veya irsaliye no'} maxLength={500} />
          </Form.Item>
          <button type="submit" hidden />
        </Form>
      </Modal>
    </Page>
  );
};
