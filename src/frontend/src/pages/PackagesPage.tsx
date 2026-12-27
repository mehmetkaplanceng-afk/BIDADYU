import React, { useState } from 'react';
import { AutoComplete, Button, Form, Input, Modal, Popconfirm, Progress, Select, Table, Upload, message } from 'antd';
import { Empty, Page } from '../components/Page';
import { usePermissions } from '../hooks/usePermissions';
import { useResource } from '../hooks/useResource';
import { formatDateTime, formatSize, matches } from '../lib/format';
import api, { errorText } from '../services/api';
import type { Package, Software, SoftwareVersion } from '../services/types';

const defaultArgs = (fileName: string) => (fileName.toLowerCase().endsWith('.exe') ? '/S' : '/qn /norestart');

const sameText = (a: string, b: string) => a.trim().toLocaleLowerCase('tr') === b.trim().toLocaleLowerCase('tr');

interface FormValues {
  softwareName: string;
  version: string;
  softwareVersionId: string;
  silentArgs: string;
}

export const PackagesPage: React.FC = () => {
  const packages = useResource<Package[]>('/Packages');
  const { canOperate } = usePermissions();
  const software = useResource<Software[]>('/Software');
  const [editing, setEditing] = useState<Package | 'new' | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const typedName: string = Form.useWatch('softwareName', form) ?? '';
  const typedSoftware = (software.data ?? []).find((s) => sameText(s.name, typedName));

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
        ? { softwareName: '', version: '', silentArgs: '' }
        : { softwareVersionId: target.softwareVersionId, silentArgs: target.silentInstallArgs },
    );
    setEditing(target);
  };

  /** Yazılım veya sürüm kayıtlı değilse ekler; sürümün kimliğini döner. */
  const ensureVersion = async (name: string, version: string): Promise<string> => {
    const { data: list } = await api.get<Software[]>('/Software');
    const existing = list.find((s) => sameText(s.name, name));
    const known = existing?.versions.find((v) => sameText(v.version, version));
    if (known) return known.id;
    const softwareId = existing?.id ?? (await api.post<Software>('/Software', { name: name.trim() })).data.id;
    const added = await api.post<SoftwareVersion>(`/Software/${softwareId}/versions`, { version: version.trim() });
    return added.data.id;
  };

  const save = async (values: FormValues) => {
    if (editing === 'new' && !file) {
      message.error('Bir paket dosyası seçin.');
      return;
    }
    setSaving(true);
    try {
      if (editing === 'new') {
        const body = new FormData();
        body.append('file', file!);
        body.append('softwareVersionId', await ensureVersion(values.softwareName, values.version));
        body.append('silentArgs', values.silentArgs);
        await api.post('/Packages/upload', body, {
          onUploadProgress: (e) => setProgress(Math.round((e.progress ?? 0) * 100)),
        });
        message.success('Paket yüklendi.');
      } else {
        await api.put(`/Packages/${(editing as Package).id}`, {
          softwareVersionId: values.softwareVersionId,
          silentArgs: values.silentArgs,
        });
        message.success('Paket güncellendi.');
      }
      setEditing(null);
      await Promise.all([packages.reload(), software.reload()]);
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
      description="Bilgisayarlara kurulacak programların kurulum dosyaları"
      failed={packages.failed}
      actions={canOperate && <Button type="primary" onClick={() => open('new')}>Paket yükle</Button>}
    >
      <Table<Package>
        size="middle"
        rowKey="id"
        loading={!packages.data && !packages.failed}
        dataSource={packages.data ?? []}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        locale={{ emptyText: <Empty action={canOperate && <Button onClick={() => open('new')}>Paket yükle</Button>}>Henüz paket yüklenmedi.</Empty> }}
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
            width: 230,
            align: 'right',
            render: (_, p) => canOperate && (
              <span className="row-actions row-actions-end">
                {p.fileSizeBytes > 0 && <Button href={`#dagitimlar?paket=${p.id}`} title="Bilgisayarlara kur">Kur</Button>}
                <Button onClick={() => open(p)}>Düzenle</Button>
                <Popconfirm title={`${p.fileName} silinsin mi?`} okText="Sil" cancelText="Vazgeç" onConfirm={() => remove(p)}>
                  <Button>Sil</Button>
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
          {editing === 'new' ? (
            <div className="form-row">
              <Form.Item
                name="softwareName"
                label="Program adı"
                extra={typedName.trim() && software.data && !typedSoftware ? 'Yeni program olarak eklenecek.' : undefined}
                rules={[{ required: true, whitespace: true, message: 'Programın adını girin.' }]}
              >
                <AutoComplete
                  options={(software.data ?? []).map((s) => ({ value: s.name }))}
                  showSearch={{ filterOption: (input, option) => matches(option?.value, input) }}
                  placeholder="7-Zip"
                />
              </Form.Item>
              <Form.Item
                name="version"
                label="Sürüm"
                rules={[{ required: true, whitespace: true, message: 'Sürümü girin.' }]}
              >
                <AutoComplete options={(typedSoftware?.versions ?? []).map((v) => ({ value: v.version }))} placeholder="26.03" />
              </Form.Item>
            </div>
          ) : (
            <Form.Item
              name="softwareVersionId"
              label="Yazılım ve sürüm"
              rules={[{ required: true, message: 'Paketin ait olduğu sürümü seçin.' }]}
            >
              <Select showSearch={{ optionFilterProp: 'label' }} options={versionOptions} placeholder="Seçin" />
            </Form.Item>
          )}
          <Form.Item
            name="silentArgs"
            label="Sessiz kurulum parametreleri"
            extra="Dosyayı seçince kendiliğinden dolar. .exe dosyalarında programa göre değişebilir: /S, /silent, /quiet"
            rules={[{ required: true, message: 'Parametre olmadan kurulum bilgisayarda onay bekleyip takılabilir.' }]}
          >
            <Input />
          </Form.Item>
          <button type="submit" hidden />
        </Form>
        {progress !== null && <Progress percent={progress} size="small" />}
      </Modal>
    </Page>
  );
};
