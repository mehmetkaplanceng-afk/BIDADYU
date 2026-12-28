import React, { useMemo, useState } from 'react';
import { Button, Dropdown, Form, Input, Modal, Popconfirm, Select, Table, Tag, message } from 'antd';
import { MoreOutlined, SearchOutlined, SendOutlined, UploadOutlined } from '@ant-design/icons';
import { Empty, Loading, Page } from '../components/Page';
import { UploadPanel } from '../components/UploadPanel';
import { SidePanel } from '../components/ui/SidePanel';
import { CopyText, SoftwareIcon } from '../components/ui/bits';
import { useData } from '../hooks/useData';
import { setRouteParams, useRoute } from '../hooks/useHash';
import { usePermissions } from '../hooks/usePermissions';
import { useRecentChanges } from '../hooks/useRecentChanges';
import { byName, formatDateTime, formatSize, matches, parseUtc } from '../lib/format';
import { usePreferences } from '../lib/preferences';
import api, { errorText } from '../services/api';
import type { Package } from '../services/types';

const typeOf = (p: Package) => /\.(\w+)$/.exec(p.fileName)?.[1].toUpperCase() ?? '—';

export const PackagesPage: React.FC = () => {
  const { packages, software } = useData();
  const { data, failed, updatedAt, reload } = packages;
  const { canOperate } = usePermissions();
  const { density } = usePreferences();
  const { params } = useRoute();
  const search = params.get('ara') ?? '';
  const [editing, setEditing] = useState<Package | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const changes = useRecentChanges(data, (p) => p.id, (p) => `${p.softwareVersionId}${p.silentInstallArgs}`);

  const all = useMemo(
    () => [...(data ?? [])].sort((a, b) => parseUtc(b.createdAt).getTime() - parseUtc(a.createdAt).getTime()),
    [data],
  );
  const visible = all.filter((p) => matches(p.fileName, search) || matches(p.softwareName, search));
  const opened = all.find((p) => p.id === params.get('ac'));
  const uploading = canOperate && params.has('yeni');
  const upload = () => setRouteParams({ yeni: '1', yazilim: null, ac: null });
  const close = () => setRouteParams({ ac: null });

  const save = async (values: { softwareVersionId: string; silentArgs: string }) => {
    setSaving(true);
    try {
      await api.put(`/Packages/${editing!.id}`, values);
      message.success('Paket güncellendi.');
      setEditing(null);
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Paket kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (pkg: Package) => {
    try {
      await api.delete(`/Packages/${pkg.id}`);
      message.success('Paket silindi.');
      close();
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Paket silinemedi.'));
    }
  };

  return (
    <Page
      title="Paketler"
      description="Bilgisayarlara kurulacak programların kurulum dosyaları"
      failed={failed}
      updatedAt={updatedAt}
      onRetry={reload}
      actions={canOperate && <Button type="primary" icon={<UploadOutlined />} onClick={upload}>Paket yükle</Button>}
    >
      {all.length > 0 && (
        <div className="toolbar">
          <Input
            allowClear
            className="toolbar-search"
            prefix={<SearchOutlined />}
            placeholder="Dosya veya program ara"
            aria-label="Paket ara"
            value={search}
            onChange={(e) => setRouteParams({ ara: e.target.value || null })}
          />
        </div>
      )}

      {!data && !failed && <Loading />}
      {data && visible.length === 0 && (
        <div className="card">
          {all.length === 0 ? (
            <Empty art="packages" action={canOperate && <Button type="primary" onClick={upload}>Paket yükle</Button>}>Henüz paket yüklenmedi.</Empty>
          ) : (
            <Empty>Aramayla eşleşen paket yok.</Empty>
          )}
        </div>
      )}
      {visible.length > 0 && (
        <Table<Package>
          className="card-table"
          scroll={{ x: 820 }}
          size={density === 'compact' ? 'small' : 'middle'}
          rowKey="id"
          sticky
          dataSource={visible}
          rowClassName={(p) => (changes.has(p.id) ? `row-${changes.get(p.id)}` : '')}
          pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }}
          columns={[
            {
              title: 'Paket',
              sorter: (a, b) => byName(a.softwareName, b.softwareName),
              render: (_, p) => (
                <button type="button" className="link-button device-name" onClick={() => setRouteParams({ ac: p.id }, true)}>
                  <SoftwareIcon name={p.softwareName} size={34} />
                  <span>
                    {p.softwareName} {p.version}
                    <span className="cell-sub">{p.fileName}</span>
                  </span>
                </button>
              ),
            },
            { title: 'Tür', width: 90, render: (_, p) => <Tag>{typeOf(p)}</Tag> },
            {
              title: 'Boyut',
              width: 120,
              sorter: (a, b) => a.fileSizeBytes - b.fileSizeBytes,
              render: (_, p) => (p.fileSizeBytes ? <span className="num">{formatSize(p.fileSizeBytes)}</span> : <span className="bad-text">Dosyası yok</span>),
            },
            { title: 'Yüklendi', width: 180, render: (_, p) => formatDateTime(p.createdAt) },
            {
              width: 140,
              align: 'right',
              render: (_, p) =>
                canOperate && (
                  <span className="row-actions row-actions-end row-actions-line">
                    {p.fileSizeBytes > 0 && <Button icon={<SendOutlined />} href={`#dagitimlar?paket=${p.id}`}>Kur</Button>}
                    <Dropdown
                      trigger={['click']}
                      menu={{
                        items: [
                          { key: 'open', label: 'Ayrıntılar', onClick: () => setRouteParams({ ac: p.id }, true) },
                          { key: 'edit', label: 'Düzenle', onClick: () => setEditing(p) },
                        ],
                      }}
                    >
                      <Button type="text" aria-label={`${p.fileName} işlemleri`} icon={<MoreOutlined />} />
                    </Dropdown>
                  </span>
                ),
            },
          ]}
        />
      )}

      <SidePanel
        open={!!opened}
        onClose={close}
        title={opened && `${opened.softwareName} ${opened.version}`}
        width={520}
        footer={
          opened &&
          canOperate && (
            <div className="panel-footer">
              <Popconfirm
                title={`${opened.fileName} silinsin mi?`}
                description="Kurulum dosyası sunucudan kaldırılır."
                okText="Sil"
                okButtonProps={{ danger: true }}
                cancelText="Vazgeç"
                onConfirm={() => remove(opened)}
              >
                <Button danger>Sil</Button>
              </Popconfirm>
              <Button onClick={() => setEditing(opened)}>Düzenle</Button>
              {opened.fileSizeBytes > 0 && <Button type="primary" icon={<SendOutlined />} href={`#dagitimlar?paket=${opened.id}`}>Bilgisayarlara kur</Button>}
            </div>
          )
        }
      >
        {opened && (
          <dl className="facts">
            <dt>Dosya</dt>
            <dd>{opened.fileName}</dd>
            <dt>Boyut</dt>
            <dd className="num">{opened.fileSizeBytes ? formatSize(opened.fileSizeBytes) : 'Dosyası yok, yeniden yükleyin'}</dd>
            <dt>Yazılım</dt>
            <dd>{opened.softwareId ? <a href={`#yazilimlar?ac=${opened.softwareId}`}>{opened.softwareName}</a> : opened.softwareName}</dd>
            <dt>Sürüm</dt>
            <dd className="mono">{opened.version}</dd>
            <dt>Kurulum parametreleri</dt>
            <dd><CopyText value={opened.silentInstallArgs} /></dd>
            <dt>Yüklendi</dt>
            <dd>{formatDateTime(opened.createdAt)}</dd>
            <dt>SHA-256</dt>
            <dd><CopyText value={opened.sha256Hash} /></dd>
          </dl>
        )}
      </SidePanel>

      <UploadPanel
        key={params.get('yazilim') ?? ''}
        open={uploading}
        softwareName={software.data?.find((s) => s.id === params.get('yazilim'))?.name}
        onClose={() => setRouteParams({ yeni: null, yazilim: null })}
      />

      <Modal
        title="Paketi düzenle"
        open={!!editing}
        okText="Kaydet"
        cancelText="Vazgeç"
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => setEditing(null)}
        onOk={form.submit}
      >
        {editing && (
          <Form
            form={form}
            layout="vertical"
            requiredMark={false}
            preserve={false}
            initialValues={{ softwareVersionId: editing.softwareVersionId, silentArgs: editing.silentInstallArgs }}
            onFinish={save}
          >
            <Form.Item name="softwareVersionId" label="Yazılım ve sürüm" rules={[{ required: true, message: 'Paketin ait olduğu sürümü seçin.' }]}>
              <Select
                showSearch={{ optionFilterProp: 'label' }}
                placeholder="Seçin"
                options={(software.data ?? [])
                  .filter((s) => s.versions.length > 0)
                  .map((s) => ({ label: s.name, options: s.versions.map((v) => ({ value: v.id, label: `${s.name} ${v.version}` })) }))}
              />
            </Form.Item>
            <Form.Item
              name="silentArgs"
              label="Sessiz kurulum parametreleri"
              rules={[{ required: true, message: 'Parametre olmadan kurulum bilgisayarda onay bekleyip takılabilir.' }]}
            >
              <Input className="mono" />
            </Form.Item>
            <button type="submit" hidden />
          </Form>
        )}
      </Modal>
    </Page>
  );
};
