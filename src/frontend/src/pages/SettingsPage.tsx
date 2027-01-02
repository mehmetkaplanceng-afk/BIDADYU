import React, { useState } from 'react';
import { Alert, Button, Form, Input, InputNumber, Popconfirm, Segmented, Select, Switch, message } from 'antd';
import { BgColorsOutlined, CloudSyncOutlined, MailOutlined, SwapOutlined, SafetyCertificateOutlined, UserOutlined } from '@ant-design/icons';
import { Loading, LoadError, Page } from '../components/Page';
import { Recaptcha } from '../components/Recaptcha';
import { Status } from '../components/Status';
import { Avatar } from '../components/ui/bits';
import { useData } from '../hooks/useData';
import { useRoute } from '../hooks/useHash';
import { usePermissions } from '../hooks/usePermissions';
import { useResource } from '../hooks/useResource';
import { ROLES, roleLabel } from '../lib/permissions';
import { setPreferences, usePreferences, type Preferences } from '../lib/preferences';
import api, { errorText } from '../services/api';
import type { Computer, User } from '../services/types';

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
  canMoveServer: boolean;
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
    <section className="card setting">
      <div className="card-head">
        <h2>E-posta gönderimi</h2>
        {email ? <Status tone="ok">Ayarlandı</Status> : <Status tone="idle">Kapalı</Status>}
      </div>
      <p className="setting-text">Şifresini unutan kullanıcılara sıfırlama bağlantısı bu hesaptan gönderilir.</p>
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
    <section className="card setting">
      <div className="card-head">
        <h2>Robot doğrulaması (reCAPTCHA)</h2>
        {recaptchaSiteKey ? <Status tone="ok">Açık</Status> : <Status tone="idle">Kapalı</Status>}
      </div>
      <p className="setting-text">
        Giriş ve şifre sıfırlama ekranlarına "Ben robot değilim" kutusu ekler. Açıkken sunucunun ve kullanıcıların
        internete erişmesi gerekir.
      </p>
      {recaptchaSiteKey && !editing ? (
        <>
          <p className="setting-text">Site anahtarı: <code>{recaptchaSiteKey}</code></p>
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
              <p className="setting-text">Anahtarların çalıştığını görmek için kutuyu işaretleyin:</p>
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

interface AgentUpdate {
  available: { version: string; downloadSize: number } | null;
  release: { version: string; computerId: string | null } | null;
}

/** 1.6.0 öncesi agent kendini güncelleyemez */
const canSelfUpdate = (c: Computer) => compareVersions(c.agentVersion, '1.6.0') >= 0;

const compareVersions = (a: string | null, b: string) => {
  const left = (a ?? '0').split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((left[i] || 0) !== (right[i] || 0)) return (left[i] || 0) - (right[i] || 0);
  return 0;
};

const AgentSection: React.FC = () => {
  const { computers } = useData();
  const { data, failed, updatedAt, reload } = useResource<AgentUpdate>('/AgentUpdate');
  const [pilot, setPilot] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (!data) return failed ? <LoadError updatedAt={updatedAt} onRetry={reload} /> : <Loading />;

  const { available, release } = data;
  const approved = (computers.data ?? []).filter((c) => c.isApproved && c.agentVersion);
  const old = available ? approved.filter((c) => compareVersions(c.agentVersion, available.version) < 0) : [];
  const ready = old.filter(canSelfUpdate);
  const manual = old.length - ready.length;
  const target = release?.computerId ? approved.find((c) => c.id === release.computerId) : undefined;
  const pilotDone = target && release && compareVersions(target.agentVersion, release.version) >= 0;

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      message.success(done);
      await reload();
    } catch (err) {
      message.error(errorText(err, 'İşlem tamamlanamadı.'));
    } finally {
      setBusy(false);
    }
  };
  const publish = (computerId: string | null) =>
    run(() => api.put('/AgentUpdate', { version: available?.version, computerId }), computerId ? 'Seçilen bilgisayara yayınlandı.' : 'Tüm bilgisayarlara yayınlandı.');

  return (
    <section className="card setting">
      <div className="card-head">
        <h2>Agent güncelleme</h2>
        {release ? <Status tone="ok">{release.computerId ? 'Denemede' : 'Yayında'}</Status> : <Status tone="idle">Yayında değil</Status>}
      </div>
      {!available ? (
        <p className="setting-text">
          Sunucuda agent dosyası yok. BİDADYU Sunucu uygulamasının klasörüne yeni BIDADYUAgent.exe dosyasını koyup uygulamayı yeniden başlatın.
        </p>
      ) : (
        <>
          <p className="setting-text">
            Sunucudaki sürüm <strong>{available.version}</strong> ({Math.round(available.downloadSize / 1e6)} MB). {approved.length} bilgisayardan{' '}
            {approved.length - old.length} tanesi güncel, {ready.length} tanesi kendini güncelleyebilir.
          </p>
          {manual > 0 && (
            <Alert
              type="info"
              showIcon
              title={`${manual} bilgisayarda 1.6.0 öncesi agent var. Onlara yeni zip bir kez elle kurulmalı.`}
              style={{ marginBottom: 16 }}
            />
          )}
          {release?.computerId && (
            <p className="setting-text">
              {target?.hostname ?? 'Seçilen bilgisayar'}: {pilotDone ? `${release.version} çalışıyor. Tüm bilgisayarlara yayınlayabilirsiniz.` : 'güncelleme bekleniyor.'}
            </p>
          )}
          {!release && (
            <div className="setting-row">
              <Select
                aria-label="Deneme bilgisayarı"
                showSearch={{ optionFilterProp: 'label' }}
                placeholder="Önce bir bilgisayarda deneyin"
                style={{ flex: 1, minWidth: 180 }}
                value={pilot}
                onChange={setPilot}
                options={ready.map((c) => ({ value: c.id, label: c.hostname }))}
                notFoundContent="Güncellenebilecek bilgisayar yok"
              />
              <Button type="primary" disabled={!pilot || busy} onClick={() => publish(pilot!)}>Bu bilgisayarda dene</Button>
            </div>
          )}
          <div className="row-actions">
            {(!release || release.computerId) && (
              <Popconfirm
                title={`Agent ${available.version} tüm bilgisayarlara yayınlansın mı?`}
                description={`${ready.length} bilgisayar sırayla güncellenir. Kullanan kişinin işi bölünmez, sorun çıkarsa eski sürüme dönülür.`}
                okText="Yayınla"
                cancelText="Vazgeç"
                onConfirm={() => publish(null)}
              >
                <Button type={pilotDone ? 'primary' : 'default'} disabled={busy}>Tüm bilgisayarlara yayınla</Button>
              </Popconfirm>
            )}
            {release && (
              <Button disabled={busy} onClick={() => run(() => api.delete('/AgentUpdate'), 'Yayın durduruldu.')}>Yayını durdur</Button>
            )}
          </div>
        </>
      )}
    </section>
  );
};

const MoveSection: React.FC<{ settings: Settings }> = ({ settings: { canMoveServer } }) => {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<{ code: string; validMinutes: number } | null>(null);

  const create = async (values: { currentPassword: string }) => {
    setBusy(true);
    setError(null);
    try {
      setIssued((await api.post('/Auth/server-move-code', values)).data);
      form.resetFields();
    } catch (err) {
      setError(errorText(err, 'Kod alınamadı.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card setting">
      <div className="card-head"><h2>Sunucuyu taşı</h2></div>
      {canMoveServer ? (
        <>
          <p className="setting-text">
            Bütün kayıtları, paketleri ve ayarları başka bir bilgisayara aktarır. Yeni bilgisayarda BİDADYU Sunucu uygulamasını
            açıp "Sunucuyu buraya taşı" düğmesine basın ve buradan aldığınız kodu yazın. Taşıma bitince bu sunucu durur.
          </p>
          {issued ? (
            <>
              <p className="setting-text">
                <code style={{ fontSize: 20, letterSpacing: 1 }}>{issued.code}</code>
              </p>
              <Alert
                type="warning"
                showIcon
                title={`Kod ${issued.validMinutes} dakika geçerli ve bir kez kullanılır. Bütün kayıtlara erişim verir, kimseye göndermeyin.`}
                style={{ marginBottom: 16 }}
              />
              <Button onClick={() => setIssued(null)}>Kodu gizle</Button>
            </>
          ) : (
            <Form form={form} layout="vertical" requiredMark={false} onFinish={create}>
              <Form.Item name="currentPassword" label="Şifreniz" rules={[{ required: true, message: 'Şifrenizi girin.' }]}>
                <Input.Password autoComplete="current-password" />
              </Form.Item>
              {error && <Alert type="error" title={error} style={{ marginBottom: 16 }} />}
              <Button type="primary" htmlType="submit" loading={busy}>Taşıma kodu al</Button>
            </Form>
          )}
        </>
      ) : (
        <p className="setting-text">
          Bu sunucu Docker'da çalışıyor. Taşımak için önce bu bilgisayarda BİDADYU Sunucu uygulamasını açıp kayıtları aktarın.
        </p>
      )}
    </section>
  );
};

const ProfileSection: React.FC = () => {
  const { user, onChangeEmail, onChangePassword, onLogout } = useData();
  const name = `${user.firstName} ${user.lastName}`.trim() || user.username;
  return (
    <section className="card setting">
      <div className="profile-hero">
        <Avatar name={name} size={64} />
        <div>
          <h2>{name}</h2>
          <span className="cell-sub">{[user.title, user.username].filter(Boolean).join(', ')}</span>
        </div>
      </div>
      <div className="setting-row">
        <div>
          <strong>Yetki: {roleLabel(user.roles[0])}</strong>
          <small>{ROLES.find((r) => r.value === user.roles[0])?.description}</small>
        </div>
      </div>
      <div className="setting-row">
        <div>
          <strong>E-posta adresi</strong>
          <small>{user.email || 'Eklenmemiş. Şifrenizi unutursanız sıfırlama bağlantısı gönderilemez.'}</small>
        </div>
        <Button onClick={onChangeEmail}>{user.email ? 'Değiştir' : 'E-posta ekle'}</Button>
      </div>
      <div className="setting-row">
        <div>
          <strong>Şifre</strong>
          <small>Değiştirdiğinizde diğer cihazlardaki oturumlarınız kapanır.</small>
        </div>
        <Button onClick={onChangePassword}>Şifre değiştir</Button>
      </div>
      <div className="setting-row">
        <div>
          <strong>Oturum</strong>
          <small>Ortak kullanılan bir bilgisayardaysanız işiniz bitince çıkış yapın.</small>
        </div>
        <Button onClick={onLogout}>Çıkış yap</Button>
      </div>
    </section>
  );
};

const AppearanceSection: React.FC = () => {
  const { theme, motion, density, ticketToasts, guideDone } = usePreferences();
  return (
    <section className="card setting">
      <div className="card-head"><h2>Görünüm ve bildirimler</h2></div>
      <p className="setting-text">Yalnızca bu tarayıcıda geçerlidir, diğer kullanıcıları etkilemez.</p>
      <div className="setting-row">
        <div>
          <strong>Tema</strong>
          <small>Sistem seçiliyken bilgisayarınızın ayarına uyar.</small>
        </div>
        <Segmented<Preferences['theme']>
          aria-label="Tema"
          value={theme}
          onChange={(value) => setPreferences({ theme: value })}
          options={[{ value: 'light', label: 'Açık' }, { value: 'dark', label: 'Koyu' }, { value: 'system', label: 'Sistem' }]}
        />
      </div>
      <div className="setting-row">
        <div>
          <strong>Hareketler</strong>
          <small>Azaltıldığında geçişler ve animasyonlar durur.</small>
        </div>
        <Segmented<Preferences['motion']>
          aria-label="Hareketler"
          value={motion}
          onChange={(value) => setPreferences({ motion: value })}
          options={[{ value: 'full', label: 'Açık' }, { value: 'reduced', label: 'Azaltılmış' }, { value: 'system', label: 'Sistem' }]}
        />
      </div>
      <div className="setting-row">
        <div>
          <strong>Liste yoğunluğu</strong>
          <small>Sıkışık görünümde ekrana daha çok satır sığar.</small>
        </div>
        <Segmented<Preferences['density']>
          aria-label="Liste yoğunluğu"
          value={density}
          onChange={(value) => setPreferences({ density: value })}
          options={[{ value: 'comfortable', label: 'Rahat' }, { value: 'compact', label: 'Sıkışık' }]}
        />
      </div>
      <div className="setting-row">
        <label htmlFor="ticket-toasts">
          <strong>Yeni talep bildirimi</strong>
          <small>Panel açıkken gelen talepler köşede gösterilir.</small>
        </label>
        <Switch id="ticket-toasts" checked={ticketToasts} onChange={(value) => setPreferences({ ticketToasts: value })} />
      </div>
      {guideDone && (
        <div className="setting-row">
          <div>
            <strong>Başlangıç adımları</strong>
            <small>Genel bakıştaki kurulum adımlarını yeniden gösterir.</small>
          </div>
          <Button onClick={() => setPreferences({ guideDone: false })}>Yeniden göster</Button>
        </div>
      )}
    </section>
  );
};

const SystemSection: React.FC<{ section: string }> = ({ section }) => {
  const { user, onChangeEmail } = useData();
  const { data, failed, updatedAt, reload } = useResource<Settings>('/Settings');
  if (!data) return failed ? <LoadError updatedAt={updatedAt} onRetry={reload} /> : <Loading />;
  if (section === 'agent') return <AgentSection />;
  if (section === 'tasima') return <MoveSection settings={data} />;
  return section === 'eposta' ? (
    <EmailSection settings={data} reload={reload} user={user} onChangeEmail={onChangeEmail} />
  ) : (
    <RecaptchaSection settings={data} reload={reload} />
  );
};

const PERSONAL = [
  { key: 'profil', label: 'Profil ve şifre', icon: <UserOutlined /> },
  { key: 'gorunum', label: 'Görünüm ve bildirimler', icon: <BgColorsOutlined /> },
];
const SYSTEM = [
  { key: 'eposta', label: 'E-posta gönderimi', icon: <MailOutlined /> },
  { key: 'recaptcha', label: 'Robot doğrulaması', icon: <SafetyCertificateOutlined /> },
  { key: 'agent', label: 'Agent güncelleme', icon: <CloudSyncOutlined /> },
  { key: 'tasima', label: 'Sunucuyu taşı', icon: <SwapOutlined /> },
];

export const SettingsPage: React.FC = () => {
  const { isSuperAdmin } = usePermissions();
  const { params } = useRoute();
  const groups = [
    { title: 'Kişisel', items: PERSONAL },
    ...(isSuperAdmin ? [{ title: 'Sistem', items: SYSTEM }] : []),
  ];
  const requested = params.get('bolum');
  const section = groups.flatMap((g) => g.items).find((i) => i.key === requested)?.key ?? 'profil';
  return (
    <Page title="Ayarlar" description="Hesabınız, görünüm tercihleri ve sistem ayarları">
      <div className="settings">
        <nav aria-label="Ayar bölümleri">
          {groups.map((g) => (
            <div key={g.title}>
              <h2>{g.title}</h2>
              {g.items.map((i) => (
                <a key={i.key} href={`#ayarlar?bolum=${i.key}`} aria-current={i.key === section ? 'page' : undefined}>
                  {i.icon}
                  {i.label}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="page-enter" key={section}>
          {section === 'profil' && <ProfileSection />}
          {section === 'gorunum' && <AppearanceSection />}
          {SYSTEM.some((i) => i.key === section) && <SystemSection section={section} />}
        </div>
      </div>
    </Page>
  );
};
