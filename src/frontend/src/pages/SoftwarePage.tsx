import React, { useState } from 'react';
import { Button, Form, Input, Modal, Popconfirm, Table, message } from 'antd';
import { Empty, Page } from '../components/Page';
import { usePermissions } from '../hooks/usePermissions';
import { useResource } from '../hooks/useResource';
import api, { errorText } from '../services/api';
import type { Software } from '../services/types';

export const SoftwarePage: React.FC = () => {
  const { data, failed, reload } = useResource<Software[]>('/Software');
  const { canOperate, canAdminister } = usePermissions();
  const [adding, setAdding] = useState(false);
  const [versionOf, setVersionOf] = useState<Software | null>(null);
  const [saving, setSaving] = useState(false);
  const [softwareForm] = Form.useForm();
  const [versionForm] = Form.useForm();

  const run = async (action: () => Promise<unknown>, success: string, failure: string) => {
    setSaving(true);
    try {
      await action();
      message.success(success);
      setAdding(false);
      setVersionOf(null);
      await reload();
    } catch (err) {
      message.error(errorText(err, failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page
      title="Yazılımlar"
      description="Dağıtabileceğiniz programların listesi. Paket yüklerken de yeni program ekleyebilirsiniz."
      failed={failed}
      actions={canOperate && <Button type="primary" onClick={() => setAdding(true)}>Yazılım ekle</Button>}
    >
      <Table<Software>
        size="middle"
        rowKey="id"
        loading={!data && !failed}
        dataSource={data ?? []}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        locale={{ emptyText: <Empty action={canOperate && <Button onClick={() => setAdding(true)}>Yazılım ekle</Button>}>Henüz yazılım eklenmedi.</Empty> }}
        columns={[
          {
            title: 'Yazılım',
            sorter: (a, b) => a.name.localeCompare(b.name, 'tr'),
            defaultSortOrder: 'ascend',
            render: (_, s) => (
              <>
                <span className="cell-main">{s.name}</span>
                {s.description && <span className="cell-sub">{s.description}</span>}
              </>
            ),
          },
          { title: 'Yayıncı', render: (_, s) => s.publisher || '—' },
          {
            title: 'Sürümler',
            render: (_, s) => {
              if (s.versions.length === 0) return '—';
              const current = s.versions.find((v) => v.isCurrent);
              const older = s.versions.filter((v) => v !== current).map((v) => v.version);
              return (
                <>
                  {current && <span className="num">{current.version} (güncel)</span>}
                  {older.length > 0 && <span className="cell-sub num">{older.join(', ')}</span>}
                </>
              );
            },
          },
          {
            width: 190,
            align: 'right',
            render: (_, s) => canOperate && (
              <span className="row-actions row-actions-end">
                <Button onClick={() => setVersionOf(s)}>Sürüm ekle</Button>
                {canAdminister && (
                  <Popconfirm
                    title={`${s.name} silinsin mi?`}
                    description="Sürümleri ve paket kayıtları da silinir."
                    okText="Sil"
                    cancelText="Vazgeç"
                    onConfirm={() => run(() => api.delete(`/Software/${s.id}`), 'Yazılım silindi.', 'Yazılım silinemedi.')}
                  >
                    <Button>Sil</Button>
                  </Popconfirm>
                )}
              </span>
            ),
          },
        ]}
      />

      <Modal
        title="Yazılım ekle"
        open={adding}
        okText="Ekle"
        cancelText="Vazgeç"
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => setAdding(false)}
        onOk={softwareForm.submit}
      >
        <Form
          form={softwareForm}
          layout="vertical"
          preserve={false}
          onFinish={(values) => run(() => api.post('/Software', values), 'Yazılım eklendi.', 'Yazılım eklenemedi.')}
        >
          <Form.Item name="name" label="Ad" rules={[{ required: true, message: 'Yazılımın adını girin.' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="publisher" label="Yayıncı">
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Açıklama">
            <Input.TextArea autoSize={{ minRows: 2 }} />
          </Form.Item>
          <button type="submit" hidden />
        </Form>
      </Modal>

      <Modal
        title={`${versionOf?.name ?? ''}: sürüm ekle`}
        open={!!versionOf}
        okText="Ekle"
        cancelText="Vazgeç"
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => setVersionOf(null)}
        onOk={versionForm.submit}
      >
        <Form
          form={versionForm}
          layout="vertical"
          preserve={false}
          onFinish={(values) =>
            run(() => api.post(`/Software/${versionOf!.id}/versions`, values), 'Sürüm eklendi.', 'Sürüm eklenemedi.')
          }
        >
          <Form.Item
            name="version"
            label="Sürüm numarası"
            extra="Eklenen sürüm güncel sürüm olarak işaretlenir."
            rules={[{ required: true, message: 'Sürüm numarasını girin.' }]}
          >
            <Input placeholder="140.0.1" />
          </Form.Item>
          <button type="submit" hidden />
        </Form>
      </Modal>
    </Page>
  );
};
