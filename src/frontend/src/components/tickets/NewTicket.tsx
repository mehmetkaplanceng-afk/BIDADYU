import React from 'react';
import { Form, Input, Modal, Radio, Select } from 'antd';
import { useData } from '../../hooks/useData';
import { setRouteParams, useRoute } from '../../hooks/useHash';
import { usePermissions } from '../../hooks/usePermissions';
import { useSave } from '../../hooks/useSave';
import { byName } from '../../lib/format';
import { PRIORITIES, TICKET_CATEGORIES } from '../../lib/tickets';
import api from '../../services/api';

/** Telefonla veya yüz yüze gelen talebi kaydeder; adresteki yeni=1 ile açılır. */
export const NewTicket: React.FC = () => {
  const { tickets, computers } = useData();
  const { canOperate } = usePermissions();
  const { params } = useRoute();
  const { saving, save } = useSave();
  const [form] = Form.useForm();
  const close = () => setRouteParams({ yeni: null });

  const submit = async (values: Record<string, unknown>) => {
    let id = '';
    const ok = await save(async () => {
      id = (await api.post('/Notifications', values)).data.id;
      await tickets.reload();
    }, 'Talep kaydedildi.', 'Talep kaydedilemedi.');
    if (ok) setRouteParams({ yeni: null, ac: id });
  };

  return (
    <Modal
      title="Talep kaydet"
      open={canOperate && params.has('yeni')}
      okText="Kaydet"
      cancelText="Vazgeç"
      confirmLoading={saving}
      destroyOnHidden
      onCancel={close}
      onOk={form.submit}
    >
      <Form form={form} layout="vertical" preserve={false} requiredMark={false} initialValues={{ isSoftware: false, priority: 'Normal' }} onFinish={submit}>
        <Form.Item name="isSoftware" label="Tür">
          <Radio.Group options={[{ value: false, label: 'Arıza kaydı' }, { value: true, label: 'Program talebi' }]} />
        </Form.Item>
        <Form.Item noStyle shouldUpdate={(a, b) => a.isSoftware !== b.isSoftware}>
          {({ getFieldValue }) =>
            !getFieldValue('isSoftware') && (
              <Form.Item name="category" label="Arıza türü" extra="Talep bu türe bakan kişiye atanır." rules={[{ required: true, message: 'Arıza türünü seçin.' }]}>
                <Select placeholder="Seçin" options={TICKET_CATEGORIES} />
              </Form.Item>
            )
          }
        </Form.Item>
        <Form.Item name="message" label="Açıklama" rules={[{ required: true, whitespace: true, message: 'Açıklama girin.' }]}>
          <Input.TextArea autoFocus autoSize={{ minRows: 3 }} maxLength={2000} />
        </Form.Item>
        <Form.Item name="requester" label="Bildiren kişi veya birim"><Input autoComplete="off" maxLength={100} /></Form.Item>
        <div className="form-half">
          <Form.Item name="computerId" label="Bilgisayar">
            <Select
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              placeholder="Seçilmedi"
              options={[...(computers.data ?? [])].sort((a, b) => byName(a.hostname, b.hostname)).map((c) => ({ value: c.id, label: c.hostname }))}
            />
          </Form.Item>
          <Form.Item name="priority" label="Öncelik"><Select options={PRIORITIES} /></Form.Item>
        </div>
        <button type="submit" hidden />
      </Form>
    </Modal>
  );
};
