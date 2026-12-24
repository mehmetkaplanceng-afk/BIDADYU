import React, { useState } from 'react';
import { Button, Form, Input, Modal, Popconfirm, Progress, Select, Table, Upload, message } from 'antd';
import { Page } from '../components/Page';
import { useResource } from '../hooks/useResource';
import { formatDateTime, formatSize } from '../lib/format';
import api, { errorText } from '../services/api';
import type { Package, Software } from '../services/types';

const defaultArgs = (fileName: string) => (fileName.toLowerCase().endsWith('.exe') ? '/S' : '/qn /norestart');

export const PackagesPage: React.FC = () => {
  const packages = useResource<Package[]>('/Packages');
  const software = useResource<Software[]>('/Software');
  const [editing, setEditing] = useState<Package | 'new' | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const versionOptions = (software.data ?? [])
    .filter((s) => s.versions.length > 0)
    .map((s) => ({
      label: s.name,
      options: s.versions.map((v) => ({ value: v.id, label: `${s.name} ${v.version}` })),
    }));

  const open = (target: Package | 'new') => {
    void software.reload();
    setFile(null);
    setProgress(null);
    form.setFieldsValue(
      target === 'new'
        ? { softwareVersionId: undefined, silentArgs: '' }
        : { softwareVersionId: target.softwareVersionId, silentArgs: target.silentInstallArgs },
    );
    setEditing(target);
  };

  const save = async (values: { softwareVersionId: string; silentArgs: string }) => {
    if (editing === 'new' && !file) {
      message.error('Bir paket dosyası seçin.');
      return;
    }
    setSaving(true);
    try {
      if (editing === 'new') {
        const body = new FormData();
        body.append('file', file!);
        body.append('softwareVersionId', values.softwareVersionId);
        body.append('silentArgs', values.silentArgs);
        await api.post('/Packages/upload', body, {
          onUploadProgress: (e) => setProgress(Math.round((e.progress ?? 0) * 100)),
        });
        message.success('Paket yüklendi.');
      } else {
        await api.put(`/Packages/${(editing as Package).id}`, values);
        message.success('Paket güncellendi.');
      }
      setEditing(null);
      await packages.reload();
    } catch (err) {
      message.error(errorText(err, 'Paket kaydedilemedi.'));
      setProgress(null);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (pkg: Package) => {
    try {
      await api.delete(`/Packages/${pkg.id}`);
      message.success('Paket silindi.');
      await packages.reload();
    } catch (err) {
      message.error(errorText(err, 'Paket silinemedi.'));
    }
  };

  return (
    <Page
      title="Paketler"
      failed={packages.failed}
      actions={<Button type="primary" onClick={() => open('new')}>Paket yükle</Button>}
    >
      <Table<Package>
        size="middle"
        rowKey="id"
        loading={!packages.data && !packages.failed}
        dataSource={packages.data ?? []}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        locale={{ emptyText: 'Henüz paket yüklenmedi.' }}
        columns={[
          {
            title: 'Dosya',
            render: (_, p) => (
              <>
                <span className="cell-main">{p.fileName}</span>
                <span className="cell-sub" title={`SHA-256: ${p.sha256Hash}`}>
                  {p.fileSizeBytes ? formatSize(p.fileSizeBytes) : 'Dosyası yok'}
                </span>
              </>
            ),
          },
          { title: 'Yazılım', render: (_, p) => `${p.softwareName} ${p.version}` },
          { title: 'Kurulum parametreleri', render: (_, p) => <code>{p.silentInstallArgs || '—'}</code> },
          { title: 'Yüklendi', width: 170, render: (_, p) => formatDateTime(p.createdAt) },
          {
            width: 150,
            align: 'right',
            render: (_, p) => (
              <span className="row-actions" style={{ justifyContent: 'flex-end' }}>
                <Button size="small" onClick={() => open(p)}>Düzenle</Button>
                <Popconfirm title={`${p.fileName} silinsin mi?`} okText="Sil" cancelText="Vazgeç" onConfirm={() => remove(p)}>
                  <Button size="small">Sil</Button>
                </Popconfirm>
              </span>
            ),
          },
        ]}
      />

      <Modal
        title={editing === 'new' ? 'Paket yükle' : 'Paketi düzenle'}
        open={editing !== null}
        okText={editing === 'new' ? 'Yükle' : 'Kaydet'}
        cancelText="Vazgeç"
        confirmLoading={saving}
        closable={!saving}
        cancelButtonProps={{ disabled: saving }}
        mask={{ closable: false }}
        forceRender
        onCancel={() => setEditing(null)}
        onOk={form.submit}
      >
        <Form form={form} layout="vertical" requiredMark={false} onFinish={save}>
          {editing === 'new' && (
            <Form.Item label="Dosya" extra=".msi, .exe veya .zip">
              <Upload
                accept=".msi,.exe,.zip"
                maxCount={1}
                fileList={file ? [{ uid: '1', name: file.name }] : []}
                onRemove={() => setFile(null)}
                beforeUpload={(selected) => {
                  setFile(selected);
                  form.setFieldValue('silentArgs', defaultArgs(selected.name));
                  return false;
                }}
              >
                <Button>Dosya seç</Button>
              </Upload>
            </Form.Item>
          )}
          <Form.Item
            name="softwareVersionId"
            label="Yazılım ve sürüm"
            extra={versionOptions.length === 0 ? 'Önce Yazılımlar sayfasından bir yazılım ve sürüm ekleyin.' : undefined}
            rules={[{ required: true, message: 'Paketin ait olduğu sürümü seçin.' }]}
          >
            <Select showSearch={{ optionFilterProp: 'label' }} options={versionOptions} placeholder="Seçin" />
          </Form.Item>
          <Form.Item
            name="silentArgs"
            label="Sessiz kurulum parametreleri"
            rules={[{ required: true, message: 'Parametre olmadan kurulum bilgisayarda onay bekleyip takılabilir.' }]}
          >
            <Input />
          </Form.Item>
        </Form>
        {progress !== null && <Progress percent={progress} size="small" />}
      </Modal>
    </Page>
  );
};
