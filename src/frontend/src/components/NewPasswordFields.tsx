import React from 'react';
import { Form, Input } from 'antd';

/** "newPassword" ve "repeat" alanları. Asıl kuralları sunucu uygular. */
export const NewPasswordFields: React.FC = () => (
  <>
    <Form.Item
      name="newPassword"
      label="Yeni şifre"
      extra="En az 10 karakter. Birkaç kelimelik bir cümle hem güçlü hem kolay hatırlanır."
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
  </>
);
