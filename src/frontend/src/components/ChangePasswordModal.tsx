import React, { useState } from 'react';
import { Button, Form, Input, Modal, message } from 'antd';
import { NewPasswordFields } from './NewPasswordFields';
import api, { errorText, saveSession } from '../services/api';

interface Props {
  open: boolean;
  /** Kurulum şifresi veya yöneticinin verdiği geçici şifreyle girildi; değişmeden panel kullanılamaz */
  forced: boolean;
  onClose: () => void;
  onChanged: () => void;
  onLogout: () => void;
}

export const ChangePasswordModal: React.FC<Props> = ({ open, forced, onClose, onChanged, onLogout }) => {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const submit = async (values: { currentPassword: string; newPassword: string }) => {
    setSaving(true);
    try {
      const res = await api.post('/Auth/change-password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      saveSession(res.data);
      message.success('Şifreniz değiştirildi. Diğer cihazlardaki oturumlar kapatıldı.');
      onChanged();
    } catch (err) {
      message.error(errorText(err, 'Şifre değiştirilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Şifre değiştir"
      open={open}
      width={420}
      closable={!forced}
      mask={{ closable: false }}
      keyboard={!forced}
      destroyOnHidden
      onCancel={onClose}
      footer={[
        <Button key="cancel" onClick={forced ? onLogout : onClose}>
          {forced ? 'Çıkış yap' : 'Vazgeç'}
        </Button>,
        <Button key="save" type="primary" loading={saving} onClick={form.submit}>
          Şifreyi değiştir
        </Button>,
      ]}
    >
      {forced && (
        <p>Şu anki şifreniz geçici. Devam etmek için yalnızca sizin bildiğiniz bir şifre belirleyin.</p>
      )}
      <Form form={form} layout="vertical" onFinish={submit} requiredMark={false} preserve={false}>
        <Form.Item name="currentPassword" label="Mevcut şifre" rules={[{ required: true, message: 'Mevcut şifrenizi girin.' }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <NewPasswordFields />
        <button type="submit" hidden />
      </Form>
    </Modal>
  );
};
