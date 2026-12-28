import React, { useMemo, useState } from 'react';
import { Button, Form, Input, Modal, Popconfirm, Segmented, Select, Table, Tag, message } from 'antd';
import { AppstoreOutlined, PlusOutlined, SearchOutlined, SendOutlined, TableOutlined, UploadOutlined } from '@ant-design/icons';
import { Empty, Loading, Page } from '../components/Page';
import { SidePanel } from '../components/ui/SidePanel';
import { SoftwareIcon } from '../components/ui/bits';
import { useData } from '../hooks/useData';
import { setRouteParams, useRoute } from '../hooks/useHash';
import { usePermissions } from '../hooks/usePermissions';
import { byName, formatSize, matches } from '../lib/format';
import { setPreferences, usePreferences, type Preferences } from '../lib/preferences';
import api, { errorText } from '../services/api';
import type { Software } from '../services/types';

const currentVersion = (s: Software) => s.versions.find((v) => v.isCurrent) ?? s.versions.at(-1);

export const SoftwarePage: React.FC = () => {
  const { software, packages } = useData();
  const { data, failed, updatedAt, reload } = software;
  const { canOperate, canAdminister } = usePermissions();
  const { softwareView: view, density } = usePreferences();
  const { params } = useRoute();
  const search = params.get('ara') ?? '';
  const publisher = params.get('yayinci') ?? '';
  const [adding, setAdding] = useState(false);
  const [versionOf, setVersionOf] = useState<Software | null>(null);
  const [saving, setSaving] = useState(false);
  const [softwareForm] = Form.useForm();
  const [versionForm] = Form.useForm();

  const all = useMemo(() => [...(data ?? [])].sort((a, b) => byName(a.name, b.name)), [data]);
  const publishers = [...new Set(all.map((s) => s.publisher).filter((p): p is string => !!p))].sort(byName);
  const visible = all.filter(
    (s) => (!publisher || s.publisher === publisher) && (matches(s.name, search) || matches(s.publisher, search)),
  );
  const opened = all.find((s) => s.id === params.get('ac'));
  const packagesOf = (s: Software) => (packages.data ?? []).filter((p) => p.softwareId === s.id);
  const open = (s: Software) => setRouteParams({ ac: s.id }, true);
  const close = () => setRouteParams({ ac: null });

  const run = async (action: () => Promise<unknown>, success: string, failure: string) => {
    setSaving(true);
    try {
      await action();
      message.success(success);
      setAdding(false);
      setVersionOf(null);
      await Promise.all([reload(), packages.reload()]);
      return true;
    } catch (err) {
      message.error(errorText(err, failure));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const remove = async (s: Software) => {
    if (await run(() => api.delete(`/Software/${s.id}`), 'Yazılım silindi.', 'Yazılım silinemedi.')) close();
  };

  const packageText = (s: Software) => {
    const count = packagesOf(s).length;
    return count ? `${count} paket` : 'Paketi yok';
  };

  return (
    <Page
      title="Yazılımlar"
      description="Dağıtabileceğiniz programlar. Paket yüklerken de yeni program ekleyebilirsiniz."
      failed={failed}
      updatedAt={updatedAt}
      onRetry={reload}
      actions={
        <>
          <Segmented<Preferences['softwareView']>
            aria-label="Görünüm"
            value={view}
            onChange={(softwareView) => setPreferences({ softwareView })}
            options={[
              { value: 'cards', icon: <AppstoreOutlined />, label: 'Kart' },
              { value: 'table', icon: <TableOutlined />, label: 'Tablo' },
            ]}
          />
          {canOperate && <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>Yazılım ekle</Button>}
        </>
      }
    >
      {all.length > 0 && (
        <div className="toolbar">
          <Input
            allowClear
            className="toolbar-search"
            prefix={<SearchOutlined />}
            placeholder="Yazılım veya yayıncı ara"
            aria-label="Yazılım ara"
            value={search}
            onChange={(e) => setRouteParams({ ara: e.target.value || null })}
          />
          {publishers.length > 1 && (
            <Select
              allowClear
              showSearch
              placeholder="Yayıncı"
              aria-label="Yayıncıya göre süz"
              style={{ minWidth: 180 }}
              value={publisher || undefined}
              onChange={(value) => setRouteParams({ yayinci: value ?? null })}
              options={publishers.map((p) => ({ value: p, label: p }))}
            />
          )}
        </div>
      )}

      {!data && !failed && <Loading />}
      {data && visible.length === 0 && (
        <div className="card">
          {all.length === 0 ? (
            <Empty art="packages" action={canOperate && <Button type="primary" onClick={() => setAdding(true)}>Yazılım ekle</Button>}>
              Henüz yazılım eklenmedi.
            </Empty>
          ) : (
            <Empty action={<Button onClick={() => setRouteParams({ ara: null, yayinci: null })}>Süzgeçleri temizle</Button>}>
              Aramayla eşleşen yazılım yok.
            </Empty>
          )}
        </div>
      )}

      {view === 'cards' && visible.length > 0 && (
        <div className="catalog">
          {visible.map((s) => (
            <button key={s.id} type="button" className="catalog-item" onClick={() => open(s)}>
              <SoftwareIcon name={s.name} size={44} />
              <span>
                <strong>{s.name}</strong>
                <small>{s.publisher || 'Yayıncı girilmemiş'}</small>
              </span>
              <span className="catalog-foot">
                <span className="mono">{currentVersion(s)?.version ?? 'Sürüm yok'}</span>
                <span>{packageText(s)}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {view === 'table' && visible.length > 0 && (
        <Table<Software>
          className="card-table"
          scroll={{ x: 640 }}
          size={density === 'compact' ? 'small' : 'middle'}
          rowKey="id"
          sticky
          dataSource={visible}
          pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }}
          columns={[
            {
              title: 'Yazılım',
              sorter: (a, b) => byName(a.name, b.name),
              render: (_, s) => (
                <button type="button" className="link-button device-name" onClick={() => open(s)}>
                  <SoftwareIcon name={s.name} size={30} />
                  {s.name}
                </button>
              ),
            },
            { title: 'Yayıncı', render: (_, s) => s.publisher || '—' },
            { title: 'Güncel sürüm', render: (_, s) => <span className="mono">{currentVersion(s)?.version ?? '—'}</span> },
            { title: 'Paket', render: (_, s) => packageText(s) },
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
                <Popconfirm
                  title={`${opened.name} silinsin mi?`}
                  description="Sürümleri, paket kayıtları ve kurulum dosyaları da silinir."
                  okText="Sil"
                  okButtonProps={{ danger: true }}
                  cancelText="Vazgeç"
                  onConfirm={() => remove(opened)}
                >
                  <Button danger>Sil</Button>
                </Popconfirm>
              )}
              <Button icon={<PlusOutlined />} onClick={() => setVersionOf(opened)}>Sürüm ekle</Button>
              <Button type="primary" icon={<UploadOutlined />} href={`#paketler?yeni=1&yazilim=${opened.id}`}>Paket yükle</Button>
            </div>
          )
        }
      >
        {opened && (
          <>
            <div className="software-hero">
              <SoftwareIcon name={opened.name} size={56} />
              <div>
                <strong>{opened.publisher || 'Yayıncı girilmemiş'}</strong>
                {opened.description && <span className="cell-sub">{opened.description}</span>}
              </div>
            </div>
            <h3>Sürümler ve paketleri</h3>
            {opened.versions.length === 0 && <Empty art="packages">Henüz sürüm eklenmedi.</Empty>}
            <ul className="versions">
              {[...opened.versions]
                .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || byName(b.version, a.version))
                .map((v) => (
                  <li key={v.id}>
                    <span className="mono">{v.version}</span>
                    {v.isCurrent && <Tag color="success">Güncel</Tag>}
                    <ul>
                      {packagesOf(opened).filter((p) => p.softwareVersionId === v.id).map((p) => (
                        <li key={p.id}>
                          <a href={`#paketler?ac=${p.id}`}>{p.fileName}</a>
                          <small>{p.fileSizeBytes ? formatSize(p.fileSizeBytes) : 'Dosyası yok'}</small>
                          {canOperate && p.fileSizeBytes > 0 && (
                            <Button size="small" icon={<SendOutlined />} href={`#dagitimlar?paket=${p.id}`}>Kur</Button>
                          )}
                        </li>
                      ))}
                      {!packagesOf(opened).some((p) => p.softwareVersionId === v.id) && <li><small>Paketi yok</small></li>}
                    </ul>
                  </li>
                ))}
            </ul>
          </>
        )}
      </SidePanel>

      <Modal
        title="Yazılım ekle"
        open={adding}
        okText="Ekle"
        cancelText="Vazgeç"
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => setAdding(false)}
        onOk={softwareForm.submit}
      >
        <Form
          form={softwareForm}
          layout="vertical"
          preserve={false}
          requiredMark={false}
          onFinish={(values) => run(() => api.post('/Software', values), 'Yazılım eklendi.', 'Yazılım eklenemedi.')}
        >
          <Form.Item name="name" label="Ad" rules={[{ required: true, whitespace: true, message: 'Yazılımın adını girin.' }]}>
            <Input autoFocus />
          </Form.Item>
          <Form.Item name="publisher" label="Yayıncı">
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Açıklama">
            <Input.TextArea autoSize={{ minRows: 2 }} />
          </Form.Item>
          <button type="submit" hidden />
        </Form>
      </Modal>

      <Modal
        title={`${versionOf?.name ?? ''}: sürüm ekle`}
        open={!!versionOf}
        okText="Ekle"
        cancelText="Vazgeç"
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => setVersionOf(null)}
        onOk={versionForm.submit}
      >
        <Form
          form={versionForm}
          layout="vertical"
          preserve={false}
          requiredMark={false}
          onFinish={(values) =>
            run(() => api.post(`/Software/${versionOf!.id}/versions`, values), 'Sürüm eklendi.', 'Sürüm eklenemedi.')
          }
        >
          <Form.Item
            name="version"
            label="Sürüm numarası"
            extra="Eklenen sürüm güncel sürüm olarak işaretlenir."
            rules={[{ required: true, whitespace: true, message: 'Sürüm numarasını girin.' }]}
          >
            <Input placeholder="140.0.1" autoFocus />
          </Form.Item>
          <button type="submit" hidden />
        </Form>
      </Modal>
    </Page>
  );
};
