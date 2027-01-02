import React, { useState } from 'react';
import { Alert, AutoComplete, Button, Checkbox, Dropdown, Form, Input, Modal, Radio, Table, Tag, Typography, message } from 'antd';
import { MoreOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { Empty, Loading, Page } from '../components/Page';
import { Status } from '../components/Status';
import { SidePanel } from '../components/ui/SidePanel';
import { Avatar } from '../components/ui/bits';
import { useData } from '../hooks/useData';
import { usePermissions } from '../hooks/usePermissions';
import { useResource } from '../hooks/useResource';
import { formatDateTime, matches, timeAgo } from '../lib/format';
import { ROLES, TITLES, roleLabel } from '../lib/permissions';
import { usePreferences } from '../lib/preferences';
import { TICKET_CATEGORIES, categoryLabel } from '../lib/tickets';
import api, { errorText } from '../services/api';
import type { Account } from '../services/types';

// Birbirine karışan karakterler (0/O, 1/l/I) yok: şifre elden veya telefonda iletilecek
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

const temporaryPassword = () => {
  const chars = Array.from(crypto.getRandomValues(new Uint32Array(12)), (n) => ALPHABET[n % ALPHABET.length]);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8)].map((part) => part.join('')).join('-');
};

const fullName = (u: Account) => `${u.firstName} ${u.lastName}`.trim() || u.username;

interface FormValues {
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  title?: string;
  areas?: string[];
  role: string;
}

export const UsersPage: React.FC = () => {
  const { user: me } = useData();
  const { density } = usePreferences();
  const { data, failed, updatedAt, reload } = useResource<Account[]>('/Users');
  const { isSuperAdmin } = usePermissions();
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [handover, setHandover] = useState<{ username: string; password: string } | null>(null);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form] = Form.useForm<FormValues>();
  const role = Form.useWatch('role', form);

  const all = data ?? [];
  const visible = all.filter((u) => [fullName(u), u.username, u.email, u.title ?? ''].some((text) => matches(text, search)));
  const uncovered = TICKET_CATEGORIES.filter((c) => !all.some((u) => u.isActive && u.areas.includes(c.value)));
  const isMe = (u: Account) => u.username === me.username;
  const canManage = (u: Account) => isSuperAdmin || !u.roles.includes('SuperAdmin');
  const editingMe = editing !== null && editing !== 'new' && isMe(editing);

  const open = (target: Account | 'new') => {
    setError(null);
    setEditing(target);
  };

  const save = async (values: FormValues) => {
    setSaving(true);
    setError(null);
    try {
      if (editing === 'new') {
        const password = temporaryPassword();
        const res = await api.post('/Users', { ...values, password });
        setHandover({ username: res.data.username, password });
      } else {
        const target = editing as Account;
        await api.put(`/Users/${target.id}`, { ...values, isActive: target.isActive });
        message.success('Kullanıcı güncellendi.');
      }
      setEditing(null);
      await reload();
    } catch (err) {
      setError(errorText(err, 'Kullanıcı kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (u: Account, isActive: boolean) => {
    try {
      await api.put(`/Users/${u.id}`, { ...u, role: u.roles[0], isActive });
      message.success(isActive ? 'Hesap yeniden açıldı.' : 'Hesap kapatıldı.');
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Hesap güncellenemedi.'));
    }
  };

  const resetPassword = async (u: Account) => {
    const password = temporaryPassword();
    try {
      await api.post(`/Users/${u.id}/reset-password`, { password });
      setHandover({ username: u.username, password });
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Şifre sıfırlanamadı.'));
    }
  };

  const confirmReset = (u: Account) =>
    Modal.confirm({
      title: `${fullName(u)} için geçici şifre verilsin mi?`,
      content: 'Mevcut şifresi geçersiz olur, açık oturumları kapanır.',
      okText: 'Şifre ver',
      cancelText: 'Vazgeç',
      onOk: () => resetPassword(u),
    });

  const confirmClose = (u: Account) =>
    Modal.confirm({
      title: `${fullName(u)} hesabı kapatılsın mı?`,
      content: 'Panele giremez. İstediğinizde yeniden açabilirsiniz.',
      okText: 'Hesabı kapat',
      okButtonProps: { danger: true },
      cancelText: 'Vazgeç',
      onOk: () => setActive(u, false),
    });

  return (
    <Page
      title="Kullanıcılar"
      description="Panele girebilen kişiler ve yetkileri"
      failed={failed}
      updatedAt={updatedAt}
      onRetry={reload}
      actions={<Button type="primary" icon={<PlusOutlined />} onClick={() => open('new')}>Kullanıcı ekle</Button>}
    >
      {all.length > 8 && (
        <div className="toolbar">
          <Input
            allowClear
            className="toolbar-search"
            prefix={<SearchOutlined />}
            placeholder="Ad veya e-posta ara"
            aria-label="Kullanıcı ara"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}
      {data && uncovered.length > 0 && (
        <Alert
          showIcon
          type="info"
          className="page-alert"
          title={`Bakan kişi seçilmemiş arıza türleri: ${uncovered.map((c) => c.label).join(', ')}`}
          description="Bu türde gelen talepler kimseye atanmadan bekler. Kişiyi düzenleyip baktığı türleri seçin."
        />
      )}
      {!data && !failed && <Loading />}
      {data && <Table<Account>
        className="card-table"
        scroll={{ x: 900 }}
        size={density === 'compact' ? 'small' : 'middle'}
        rowKey="id"
        dataSource={visible}
        pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }}
        locale={{ emptyText: <Empty>Aramayla eşleşen kullanıcı yok.</Empty> }}
        columns={[
          {
            title: 'Kullanıcı',
            render: (_, u) => (
              <span className="device-name">
                <Avatar name={fullName(u)} size={38} />
                <span>
                  <span className="cell-main">{fullName(u)}{isMe(u) && ' (siz)'}</span>
                  <span className="cell-sub wrap">{[u.username, u.email].filter(Boolean).join(', ')}</span>
                </span>
              </span>
            ),
          },
          {
            title: 'Unvan ve arıza türleri',
            render: (_, u) => (
              <>
                <span className="cell-main">{u.title ?? '—'}</span>
                <span className="cell-sub wrap">{u.areas.map(categoryLabel).filter(Boolean).join(', ')}</span>
              </>
            ),
          },
          { title: 'Yetki', render: (_, u) => <Tag className={`role role-${u.roles[0]}`}>{roleLabel(u.roles[0])}</Tag> },
          {
            title: 'Durum',
            render: (_, u) => (
              <>
                {!u.isActive && <Status tone="idle">Kapalı</Status>}
                {u.isActive && u.mustChangePassword && <Status tone="wait">Geçici şifreli</Status>}
                {u.isActive && !u.mustChangePassword && <Status tone="ok">Açık</Status>}
                <span className="cell-sub" title={u.lastLoginAt ? formatDateTime(u.lastLoginAt) : undefined}>
                  {u.lastLoginAt ? `Son giriş ${timeAgo(u.lastLoginAt)}` : 'Hiç girmedi'}
                </span>
              </>
            ),
          },
          {
            align: 'right',
            render: (_, u) =>
              canManage(u) && (
                <span className="row-actions row-actions-end row-actions-line">
                  <Button onClick={() => open(u)}>Düzenle</Button>
                  {!isMe(u) && (
                    <Dropdown
                      trigger={['click']}
                      menu={{
                        items: u.isActive
                          ? [
                              { key: 'password', label: 'Geçici şifre ver', onClick: () => confirmReset(u) },
                              { key: 'close', label: 'Hesabı kapat', danger: true, onClick: () => confirmClose(u) },
                            ]
                          : [{ key: 'open', label: 'Hesabı yeniden aç', onClick: () => setActive(u, true) }],
                      }}
                    >
                      <Button type="text" aria-label={`${fullName(u)} işlemleri`} icon={<MoreOutlined />} />
                    </Dropdown>
                  )}
                </span>
              ),
          },
        ]}
      />}

      <SidePanel
        width={520}
        title={editing === 'new' ? 'Kullanıcı ekle' : 'Kullanıcıyı düzenle'}
        open={editing !== null}
        dirty={() => form.isFieldsTouched()}
        onClose={() => setEditing(null)}
        footer={
          <div className="panel-footer">
            <Button onClick={() => setEditing(null)}>Vazgeç</Button>
            <Button type="primary" loading={saving} onClick={form.submit}>{editing === 'new' ? 'Ekle' : 'Kaydet'}</Button>
          </div>
        }
      >
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          preserve={false}
          initialValues={editing && editing !== 'new' ? { ...editing, title: editing.title ?? undefined, role: editing.roles[0] } : { role: 'ITOperator', areas: [] }}
          onFinish={save}
        >
          <div className="form-half">
            <Form.Item name="firstName" label="Ad" rules={[{ required: true, whitespace: true, message: 'Adını girin.' }]}>
              <Input autoComplete="off" />
            </Form.Item>
            <Form.Item name="lastName" label="Soyad">
              <Input autoComplete="off" />
            </Form.Item>
          </div>
          <Form.Item name="title" label="Unvan" extra="Listeden seçin veya yazın. Unvan tek başına yetki vermez.">
            <AutoComplete options={TITLES.map((value) => ({ value }))} maxLength={80} placeholder="Örneğin: Tekniker" />
          </Form.Item>
          <Form.Item
            name="email"
            label="E-posta"
            extra="Şifresini unutursa sıfırlama bağlantısı bu adrese gider."
            rules={[
              { required: !editingMe, message: 'E-posta adresini girin.' },
              { type: 'email', message: 'Geçerli bir e-posta adresi girin.' },
            ]}
          >
            <Input type="email" autoComplete="off" placeholder="ad.soyad@adiyaman.edu.tr" />
          </Form.Item>
          {editing === 'new' && (
            <Form.Item
              name="username"
              label="Kullanıcı adı"
              extra="Türkçe karakter ve boşluk olmadan, örneğin ayse.yilmaz"
              rules={[
                { required: true, message: 'Kullanıcı adını girin.' },
                { pattern: /^[a-zA-Z0-9._-]{3,50}$/, message: 'En az 3 karakter; harf (a-z), rakam, nokta, tire ve alt çizgi.' },
              ]}
            >
              <Input autoComplete="off" autoCapitalize="none" />
            </Form.Item>
          )}
          <Form.Item name="role" label="Yetki" extra={editingMe ? 'Kendi yetkinizi değiştiremezsiniz.' : undefined}>
            <Radio.Group className="role-options" disabled={editingMe}>
              {ROLES.filter((r) => isSuperAdmin || r.value !== 'SuperAdmin').map((r) => (
                <Radio key={r.value} value={r.value}>
                  {r.label}
                  <span className="cell-sub">{r.description}</span>
                </Radio>
              ))}
            </Radio.Group>
          </Form.Item>
          {role !== 'Viewer' && (
            <Form.Item name="areas" label="Baktığı arıza türleri" extra="Bu türde gelen talepler kendiliğinden bu kişiye atanır. Birden çok kişi varsa açık talebi az olana gider.">
              <Checkbox.Group className="area-options" options={TICKET_CATEGORIES} />
            </Form.Item>
          )}
          {error && <Alert type="error" title={error} />}
          <button type="submit" hidden />
        </Form>
      </SidePanel>

      <Modal
        title="Giriş bilgilerini iletin"
        open={handover !== null}
        mask={{ closable: false }}
        onCancel={() => setHandover(null)}
        footer={<Button type="primary" onClick={() => setHandover(null)}>Tamam</Button>}
      >
        {handover && (
          <>
            <p>Bu geçici şifre bir daha gösterilmez. Kullanıcı ilk girişinde kendi şifresini belirleyecek.</p>
            <dl className="facts">
              <dt>Panel adresi</dt>
              <dd>{window.location.origin}</dd>
              <dt>Kullanıcı adı</dt>
              <dd>{handover.username}</dd>
              <dt>Geçici şifre</dt>
              <dd><code>{handover.password}</code></dd>
            </dl>
            <Typography.Text
              copyable={{
                text: `BİDADYU paneli: ${window.location.origin}\nKullanıcı adı: ${handover.username}\nGeçici şifre: ${handover.password}`,
                tooltips: ['Kopyala', 'Kopyalandı'],
              }}
            >
              Bilgileri kopyala
            </Typography.Text>
          </>
        )}
      </Modal>
    </Page>
  );
};
