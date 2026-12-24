import React, { useState } from 'react';
import { Button, Form, Input, Modal, message } from 'antd';
import api, { errorText, saveSession } from '../services/api';

interface Props {
  open: boolean;
  /** Kurulum şifresiyle girildiyse şifre değişmeden panel kullanılamaz */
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
        <p>Bu hesap herkesin bildiği kurulum şifresini kullanıyor. Devam etmek için yeni bir şifre belirleyin.</p>
      )}
      <Form form={form} layout="vertical" onFinish={submit} requiredMark={false} preserve={false}>
        <Form.Item name="currentPassword" label="Mevcut şifre" rules={[{ required: true, message: 'Mevcut şifrenizi girin.' }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <Form.Item
          name="newPassword"
          label="Yeni şifre"
          extra="En az 10 karakter"
          rules={[
            { required: true, message: 'Yeni şifreyi girin.' },
            { min: 10, message: 'En az 10 karakter olmalı.' },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="repeat"
          label="Yeni şifre (tekrar)"
          dependencies={['newPassword']}
          rules={[
            { required: true, message: 'Yeni şifreyi tekrar girin.' },
            ({ getFieldValue }) => ({
              validator: (_, value) =>
                !value || value === getFieldValue('newPassword')
                  ? Promise.resolve()
                  : Promise.reject(new Error('Şifreler aynı değil.')),
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
};
