import React, { useState } from 'react';
import { Form, Input, Modal, message } from 'antd';
import api, { errorText, updateUser } from '../services/api';
import type { User } from '../services/types';

interface Props {
  user: User;
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}

export const EmailModal: React.FC<Props> = ({ user, open, onClose, onChanged }) => {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const submit = async (values: { email: string; currentPassword: string }) => {
    setSaving(true);
    try {
      const res = await api.put('/Auth/email', values);
      updateUser({ email: res.data.email });
      message.success('E-posta adresiniz kaydedildi.');
      onChanged();
    } catch (err) {
      message.error(errorText(err, 'E-posta adresi kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="E-posta adresi"
      open={open}
      width={420}
      okText="Kaydet"
      cancelText="Vazgeç"
      confirmLoading={saving}
      destroyOnHidden
      onCancel={onClose}
      onOk={form.submit}
    >
      <p>Şifrenizi unutursanız sıfırlama bağlantısı bu adrese gönderilir.</p>
      <Form form={form} layout="vertical" requiredMark={false} preserve={false} initialValues={{ email: user.email }} onFinish={submit}>
        <Form.Item
          name="email"
          label="E-posta adresiniz"
          rules={[
            { required: true, message: 'E-posta adresinizi girin.' },
            { type: 'email', message: 'Geçerli bir e-posta adresi girin.' },
          ]}
        >
          <Input type="email" autoComplete="email" placeholder="ad.soyad@adiyaman.edu.tr" />
        </Form.Item>
        <Form.Item
          name="currentPassword"
          label="Şifreniz"
          extra="Değişikliği sizin yaptığınızı doğrulamak için"
          rules={[{ required: true, message: 'Şifrenizi girin.' }]}
        >
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <button type="submit" hidden />
      </Form>
    </Modal>
  );
};
