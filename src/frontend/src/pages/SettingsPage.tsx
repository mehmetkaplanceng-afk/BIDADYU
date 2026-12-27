import React, { useState } from 'react';
import { Alert, Button, Form, Input, InputNumber, Popconfirm, Spin, message } from 'antd';
import { Page } from '../components/Page';
import { Recaptcha } from '../components/Recaptcha';
import { Status } from '../components/Status';
import { useResource } from '../hooks/useResource';
import api, { errorText } from '../services/api';
import type { User } from '../services/types';

interface EmailSettings {
  host: string;
  port: number;
  username: string;
  from: string;
  publicUrl: string;
  hasPassword: boolean;
}

interface Settings {
  email: EmailSettings | null;
  recaptchaSiteKey: string | null;
}

interface SectionProps {
  settings: Settings;
  reload: () => Promise<void>;
}

const EmailSection: React.FC<SectionProps & { user: User; onChangeEmail: () => void }> = ({
  settings: { email },
  reload,
  user,
  onChangeEmail,
}) => {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const test = async () => {
    setBusy(true);
    setError(null);
    try {
      message.success((await api.post('/Settings/email/test')).data.message);
    } catch (err) {
      setError(errorText(err, 'Deneme iletisi gönderilemedi.'));
    } finally {
      setBusy(false);
    }
  };

  const save = async (values: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await api.put('/Settings/email', values);
      form.setFieldValue('password', '');
      await reload();
      message.success('E-posta ayarları kaydedildi.');
      if (user.email) await test();
    } catch (err) {
      setError(errorText(err, 'Ayarlar kaydedilemedi.'));
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    try {
      await api.delete('/Settings/email');
      form.resetFields();
      setError(null);
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Kapatılamadı.'));
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="section-title">E-posta gönderimi</h2>
        {email ? <Status tone="ok">Ayarlandı</Status> : <Status tone="idle">Kapalı</Status>}
      </div>
      <p className="panel-text">Şifresini unutan kullanıcılara sıfırlama bağlantısı bu hesaptan gönderilir.</p>
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={email ?? { port: 587, publicUrl: window.location.origin }}
        onFinish={save}
      >
        <div className="form-row">
          <Form.Item
            name="host"
            label="Posta sunucusu (SMTP)"
            rules={[{ required: true, whitespace: true, message: 'Sunucu adresini girin.' }]}
          >
            <Input placeholder="smtp.adiyaman.edu.tr" autoComplete="off" />
          </Form.Item>
          <Form.Item name="port" label="Port" rules={[{ required: true, message: 'Portu girin.' }]}>
            <InputNumber min={1} max={65535} controls={false} style={{ width: '100%' }} />
          </Form.Item>
        </div>
        <Form.Item
          name="username"
          label="Kullanıcı adı"
          extra="Çoğunlukla e-posta adresinin tamamıdır. Sunucu giriş istemiyorsa boş bırakın."
        >
          <Input autoComplete="off" />
        </Form.Item>
        <Form.Item
          name="password"
          label="E-posta hesabının şifresi"
          extra={email?.hasPassword ? 'Kayıtlı bir şifre var. Değiştirmeyecekseniz boş bırakın.' : 'Gmail kullanıyorsanız uygulama şifresi gerekir.'}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="from"
          label="Gönderen adresi"
          rules={[
            { required: true, message: 'Gönderen adresini girin.' },
            { type: 'email', message: 'Geçerli bir e-posta adresi girin.' },
          ]}
        >
          <Input placeholder="bidb@adiyaman.edu.tr" autoComplete="off" />
        </Form.Item>
        <Form.Item
          name="publicUrl"
          label="Panelin adresi"
          extra="E-postadaki bağlantı bu adresi açar. Kullanıcıların tarayıcıya yazdığı adres olmalı; localhost yalnızca bu bilgisayarda çalışır."
          rules={[{ required: true, whitespace: true, message: 'Panelin adresini girin.' }]}
        >
          <Input />
        </Form.Item>
        {!user.email && (
          <Alert
            type="warning"
            style={{ marginBottom: 16 }}
            title="Deneme iletisi alabilmek için önce kendi e-posta adresinizi ekleyin."
            action={<Button onClick={onChangeEmail}>E-posta ekle</Button>}
          />
        )}
        {error && <Alert type="error" title={error} style={{ marginBottom: 16 }} />}
        <div className="row-actions">
          <Button type="primary" htmlType="submit" loading={busy}>
            {user.email ? 'Kaydet ve deneme iletisi gönder' : 'Kaydet'}
          </Button>
          {email && (
            <Popconfirm
              title="E-posta gönderimi kapatılsın mı?"
              description="Kullanıcılar şifrelerini sıfırlayamaz."
              okText="Kapat"
              cancelText="Vazgeç"
              onConfirm={disable}
            >
              <Button disabled={busy}>Kapat</Button>
            </Popconfirm>
          )}
        </div>
      </Form>
    </section>
  );
};

const RecaptchaSection: React.FC<SectionProps> = ({ settings: { recaptchaSiteKey }, reload }) => {
  const [form] = Form.useForm();
  const [editing, setEditing] = useState(false);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setEditing(false);
    setPreviewKey(null);
    setToken(null);
    setError(null);
  };

  const save = async (values: { siteKey: string; secretKey: string }) => {
    // İlk adım: kutuyu yeni site anahtarıyla göster
    if (previewKey !== values.siteKey.trim()) {
      setToken(null);
      setError(null);
      setPreviewKey(values.siteKey.trim());
      return;
    }
    if (!token) {
      setError('"Ben robot değilim" kutusunu işaretleyin.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.put('/Settings/recaptcha', { ...values, recaptchaToken: token });
      message.success('reCAPTCHA açıldı. Giriş ekranında artık doğrulama istenecek.');
      reset();
      await reload();
    } catch (err) {
      setError(errorText(err, 'Anahtarlar kaydedilemedi.'));
      setToken(null);
      setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    try {
      await api.delete('/Settings/recaptcha');
      reset();
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Kapatılamadı.'));
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="section-title">Robot doğrulaması (reCAPTCHA)</h2>
        {recaptchaSiteKey ? <Status tone="ok">Açık</Status> : <Status tone="idle">Kapalı</Status>}
      </div>
      <p className="panel-text">
        Giriş ve şifre sıfırlama ekranlarına "Ben robot değilim" kutusu ekler. Açıkken sunucunun ve kullanıcıların
        internete erişmesi gerekir.
      </p>
      {recaptchaSiteKey && !editing ? (
        <>
          <p className="panel-text">Site anahtarı: <code>{recaptchaSiteKey}</code></p>
          <div className="row-actions">
            <Button onClick={() => setEditing(true)}>Anahtarları değiştir</Button>
            <Popconfirm
              title="Robot doğrulaması kapatılsın mı?"
              description="Kayıtlı anahtarlar silinir."
              okText="Kapat"
              cancelText="Vazgeç"
              onConfirm={disable}
            >
              <Button>Kapat</Button>
            </Popconfirm>
          </div>
        </>
      ) : (
        <Form form={form} layout="vertical" requiredMark={false} preserve={false} onFinish={save}>
          <Form.Item
            name="siteKey"
            label="Site anahtarı"
            extra={
              <>
                <a href="https://www.google.com/recaptcha/admin/create" target="_blank" rel="noreferrer">Google’ın sayfasından</a>{' '}
                v2, "Ben robot değilim" türünde alınır. Alan adı olarak <code>{window.location.hostname}</code> ekli olmalı.
              </>
            }
            rules={[{ required: true, whitespace: true, message: 'Site anahtarını girin.' }]}
          >
            <Input autoComplete="off" spellCheck={false} />
          </Form.Item>
          <Form.Item
            name="secretKey"
            label="Gizli anahtar"
            extra="Şifrelenerek saklanır ve bir daha gösterilmez."
            rules={[{ required: true, whitespace: true, message: 'Gizli anahtarı girin.' }]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          {previewKey && (
            <>
              <p className="panel-text">Anahtarların çalıştığını görmek için kutuyu işaretleyin:</p>
              <Recaptcha key={`${previewKey}-${attempt}`} siteKey={previewKey} onChange={setToken} />
            </>
          )}
          {error && <Alert type="error" title={error} style={{ marginBottom: 16 }} />}
          <div className="row-actions">
            <Button type="primary" htmlType="submit" loading={busy}>
              {previewKey ? 'Doğrula ve aç' : 'Devam et'}
            </Button>
            {recaptchaSiteKey && <Button onClick={reset}>Vazgeç</Button>}
          </div>
        </Form>
      )}
    </section>
  );
};

export const SettingsPage: React.FC<{ user: User; onChangeEmail: () => void }> = ({ user, onChangeEmail }) => {
  const { data, failed, reload } = useResource<Settings>('/Settings');
  return (
    <Page title="Ayarlar" description="E-posta gönderimi ve giriş güvenliği" failed={failed}>
      {data ? (
        <>
          <EmailSection settings={data} reload={reload} user={user} onChangeEmail={onChangeEmail} />
          <RecaptchaSection settings={data} reload={reload} />
        </>
      ) : (
        !failed && <Spin style={{ display: 'block', margin: '48px auto' }} />
      )}
    </Page>
  );
};
