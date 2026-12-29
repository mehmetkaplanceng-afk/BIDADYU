import { useState } from 'react';
import { message } from 'antd';
import { errorText } from '../services/api';

/** Kaydetme isteğini çalıştırır, sonucunu bildirir; başarısızsa false döner. */
export const useSave = () => {
  const [saving, setSaving] = useState(false);
  const save = async (action: () => Promise<unknown>, success: string, failure: string) => {
    setSaving(true);
    try {
      await action();
      message.success(success);
      return true;
    } catch (err) {
      message.error(errorText(err, failure));
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { saving, save };
};
