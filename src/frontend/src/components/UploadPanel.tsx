import React, { useRef, useState } from 'react';
import { Alert, AutoComplete, Button, Form, Input, Progress, Upload, message } from 'antd';
import { FileZipOutlined, InboxOutlined } from '@ant-design/icons';
import axios from 'axios';
import { useData } from '../hooks/useData';
import { formatSize, matches } from '../lib/format';
import api, { errorText } from '../services/api';
import type { Software, SoftwareVersion } from '../services/types';
import { SidePanel } from './ui/SidePanel';

const MAX_BYTES = 4 * 1024 ** 3;

const defaultArgs = (fileName: string) => (fileName.toLowerCase().endsWith('.exe') ? '/S' : '/qn /norestart');

const sameText = (a: string, b: string) => a.trim().toLocaleLowerCase('tr') === b.trim().toLocaleLowerCase('tr');

const duration = (seconds: number) =>
  seconds < 60 ? `${Math.max(1, Math.round(seconds))} sn` : `${Math.floor(seconds / 60)} dk ${Math.round(seconds % 60)} sn`;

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

interface FormValues {
  softwareName: string;
  version: string;
  silentArgs: string;
}

interface Transfer {
  percent: number;
  loaded: number;
  /** Bayt/saniye; ilk ölçüme kadar null */
  speed: number | null;
}

interface Props {
  open: boolean;
  softwareName?: string;
  onClose: () => void;
}

export const UploadPanel: React.FC<Props> = ({ open, softwareName, onClose }) => {
  const { software, packages } = useData();
  const [form] = Form.useForm<FormValues>();
  const [file, setFile] = useState<File | null>(null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const typedName = Form.useWatch('softwareName', form) ?? '';
  const typedSoftware = (software.data ?? []).find((s) => sameText(s.name, typedName));

  const reset = () => {
    setFile(null);
    setTransfer(null);
    setError(null);
    setDone(null);
    form.resetFields();
  };

  const close = () => {
    abort.current?.abort();
    reset();
    onClose();
  };

  const choose = (selected: File) => {
    setError(null);
    if (!/\.(msi|exe|zip)$/i.test(selected.name)) setError('Yalnızca .msi, .exe veya .zip dosyası yüklenebilir.');
    else if (selected.size === 0) setError('Dosya boş.');
    else if (selected.size > MAX_BYTES) setError(`Dosya ${formatSize(selected.size)}. En fazla 4 GB yüklenebilir.`);
    else {
      setFile(selected);
      form.setFieldValue('silentArgs', defaultArgs(selected.name));
    }
    return false;
  };

  const save = async (values: FormValues) => {
    if (!file) {
      setError('Bir kurulum dosyası seçin.');
      return;
    }
    setSaving(true);
    setError(null);
    const controller = new AbortController();
    abort.current = controller;
    const began = performance.now();
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('softwareVersionId', await ensureVersion(values.softwareName, values.version));
      body.append('silentArgs', values.silentArgs);
      setTransfer({ percent: 0, loaded: 0, speed: null });
      const res = await api.post('/Packages/upload', body, {
        signal: controller.signal,
        onUploadProgress: (e) => {
          const seconds = (performance.now() - began) / 1000;
          setTransfer({
            percent: Math.round((e.progress ?? 0) * 100),
            loaded: e.loaded,
            speed: seconds > 1 ? e.loaded / seconds : null,
          });
        },
      });
      await Promise.all([packages.reload(), software.reload()]);
      setDone(res.data?.id ?? '');
    } catch (err) {
      if (axios.isCancel(err)) message.info('Yükleme iptal edildi.');
      else setError(errorText(err, 'Paket yüklenemedi.'));
      setTransfer(null);
    } finally {
      setSaving(false);
    }
  };

  const remaining = transfer?.speed && file ? (file.size - transfer.loaded) / transfer.speed : null;

  return (
    <SidePanel
      open={open}
      title="Paket yükle"
      width={540}
      onClose={close}
      dirty={() => !done && (saving || !!file || form.isFieldsTouched())}
      footer={
        done === null ? (
          <div className="panel-footer">
            <Button onClick={saving ? () => abort.current?.abort() : close}>{saving ? 'Yüklemeyi durdur' : 'Vazgeç'}</Button>
            <Button type="primary" loading={saving} onClick={form.submit}>{error && file ? 'Yeniden dene' : 'Yükle'}</Button>
          </div>
        ) : (
          <div className="panel-footer">
            <Button onClick={reset}>Başka paket yükle</Button>
            {done ? <Button type="primary" href={`#dagitimlar?paket=${done}`}>Bilgisayarlara kur</Button> : <Button type="primary" onClick={close}>Tamam</Button>}
          </div>
        )
      }
    >
      {done !== null ? (
        <div className="success" role="status">
          <svg viewBox="0 0 80 80" width="88" height="88" aria-hidden="true">
            <circle cx="40" cy="40" r="34" pathLength="1" />
            <path d="m25 41 11 11 20-23" pathLength="1" />
          </svg>
          <h3>Paket yüklendi</h3>
          <p>{file?.name}</p>
        </div>
      ) : (
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          disabled={saving}
          initialValues={{ softwareName: softwareName ?? '', version: '', silentArgs: '' }}
          onFinish={save}
        >
          {transfer ? (
            <div className="transfer" role="status">
              <svg viewBox="0 0 200 60" aria-hidden="true">
                <rect className="transfer-file" x="8" y="12" width="30" height="36" rx="4" />
                <path className="transfer-line" d="M48 30h104" />
                <path className="map-packet" d="M48 30h104" />
                <g transform="translate(174 30) scale(.62)">
                  <rect className="transfer-file" x="-25" y="-24" width="50" height="14" rx="4" />
                  <rect className="transfer-file" x="-25" y="-7" width="50" height="14" rx="4" />
                  <rect className="transfer-file" x="-25" y="10" width="50" height="14" rx="4" />
                </g>
              </svg>
              <Progress percent={transfer.percent} status="active" />
              <p className="num">
                {transfer.percent >= 100
                  ? 'Dosya sunucuya ulaştı, doğrulanıyor'
                  : `${formatSize(transfer.loaded)} / ${formatSize(file!.size)}${transfer.speed ? `, ${formatSize(transfer.speed)}/sn` : ''}${remaining ? `, kalan ${duration(remaining)}` : ''}`}
              </p>
            </div>
          ) : (
            <Form.Item>
              <Upload.Dragger accept=".msi,.exe,.zip" maxCount={1} showUploadList={false} beforeUpload={choose} className="drop">
                {file ? (
                  <>
                    <FileZipOutlined className="drop-icon" />
                    <strong>{file.name}</strong>
                    <span className="cell-sub">{formatSize(file.size)}. Değiştirmek için tıklayın veya başka dosya bırakın.</span>
                  </>
                ) : (
                  <>
                    <InboxOutlined className="drop-icon" />
                    <strong>Kurulum dosyasını buraya bırakın</strong>
                    <span className="cell-sub">veya seçmek için tıklayın. .msi, .exe, .zip; en fazla 4 GB</span>
                  </>
                )}
              </Upload.Dragger>
            </Form.Item>
          )}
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
            <Form.Item name="version" label="Sürüm" rules={[{ required: true, whitespace: true, message: 'Sürümü girin.' }]}>
              <AutoComplete options={(typedSoftware?.versions ?? []).map((v) => ({ value: v.version }))} placeholder="26.03" />
            </Form.Item>
          </div>
          <Form.Item
            name="silentArgs"
            label="Sessiz kurulum parametreleri"
            extra="Dosyayı seçince kendiliğinden dolar. .exe dosyalarında programa göre değişebilir: /S, /silent, /quiet"
            rules={[{ required: true, message: 'Parametre olmadan kurulum bilgisayarda onay bekleyip takılabilir.' }]}
          >
            <Input className="mono" />
          </Form.Item>
          {error && <Alert type="error" showIcon title={error} />}
          <button type="submit" hidden />
        </Form>
      )}
    </SidePanel>
  );
};
