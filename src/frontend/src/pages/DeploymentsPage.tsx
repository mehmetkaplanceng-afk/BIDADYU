import React, { useState } from 'react';
import { Button, Form, Input, Modal, Popconfirm, Radio, Select, Table, message } from 'antd';
import { Empty, Page } from '../components/Page';
import { Status } from '../components/Status';
import { useResource } from '../hooks/useResource';
import { formatDateTime, parseUtc, plainText } from '../lib/format';
import { installHint } from '../lib/installErrors';
import api, { errorText } from '../services/api';
import type { Computer, Deployment, DeploymentTarget, Package } from '../services/types';

const INSTALL = 1;
const COPY_ONLY = 5;

const isOffline = (t: DeploymentTarget) => !t.lastSeen || Date.now() - parseUtc(t.lastSeen).getTime() > 45_000;

const TargetStatus: React.FC<{ target: DeploymentTarget }> = ({ target }) => {
  switch (target.status) {
    case 'Success':
      return <Status tone="ok">Tamamlandı</Status>;
    case 'Failed':
      return <Status tone="bad">Başarısız</Status>;
    case 'Downloading':
      return <Status tone="busy">İndiriliyor</Status>;
    case 'Installing':
      return <Status tone="busy">Kuruluyor</Status>;
    default:
      return isOffline(target) ? (
        <Status tone="idle">Çevrimdışı, bağlanınca başlayacak</Status>
      ) : (
        <Status tone="wait">Sırada</Status>
      );
  }
};

const TargetMessage: React.FC<{ target: DeploymentTarget }> = ({ target }) => {
  const text = plainText(target.message);
  const hint = target.status === 'Failed' ? installHint(text) : null;
  return (
    <>
      {text || '—'}
      {hint && <span className="cell-sub">{hint}</span>}
    </>
  );
};

const JobStatus: React.FC<{ job: Deployment }> = ({ job }) => {
  const finished = job.successCount + job.failedCount;
  if (finished === job.totalTargets) {
    return job.failedCount === 0 ? (
      <Status tone="ok">Tamamlandı</Status>
    ) : (
      <Status tone="bad">{job.failedCount} bilgisayarda başarısız</Status>
    );
  }
  const started = finished > 0 || job.targetComputers.some((t) => ['Downloading', 'Installing'].includes(t.status));
  return started ? <Status tone="busy">Sürüyor</Status> : <Status tone="wait">Bekliyor</Status>;
};

interface Props {
  /** Pencere bu paket seçili olarak açılır */
  packageId?: string;
  startNew?: boolean;
  /** Satırı açık gösterilecek dağıtım */
  expandedId?: string;
}

export const DeploymentsPage: React.FC<Props> = ({ packageId, startNew, expandedId }) => {
  const { data, failed, reload } = useResource<Deployment[]>('/Deployments', 6_000);
  const packages = useResource<Package[]>('/Packages');
  const computers = useResource<Computer[]>('/Computers');
  const [creating, setCreating] = useState(!!packageId || !!startNew);
  const [expanded, setExpanded] = useState<readonly React.Key[]>(expandedId ? [expandedId] : []);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const deployable = (packages.data ?? []).filter((p) => p.fileSizeBytes > 0);
  const targets = (computers.data ?? [])
    .filter((c) => c.isApproved)
    .sort((a, b) => a.hostname.localeCompare(b.hostname, 'tr', { numeric: true }));

  const close = () => {
    setCreating(false);
    // Yenilenince pencere tekrar açılmasın
    window.location.replace('#dagitimlar');
  };

  const create = async (values: { packageId: string; action: number; targetComputerIds: string[]; description?: string }) => {
    const pkg = deployable.find((p) => p.id === values.packageId)!;
    setSaving(true);
    try {
      await api.post('/Deployments', { ...values, softwareId: pkg.softwareId, softwareVersionId: pkg.softwareVersionId });
      message.success('Dağıtım başlatıldı. İlerlemeyi bu sayfadan izleyebilirsiniz.');
      close();
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Dağıtım başlatılamadı.'));
    } finally {
      setSaving(false);
    }
  };

  const openNew = () => {
    void packages.reload();
    void computers.reload();
    setCreating(true);
  };

  const remove = async (job: Deployment) => {
    try {
      await api.delete(`/Deployments/${job.id}`);
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Dağıtım silinemedi.'));
    }
  };

  return (
    <Page
      title="Dağıtımlar"
      description="Bilgisayarlara gönderilen kurulumlar. Sonucu bilgisayar bazında görmek için satırı açın."
      failed={failed}
      actions={
        <Button
          type="primary"
          onClick={openNew}
        >
          Yeni dağıtım
        </Button>
      }
    >
      <Table<Deployment>
        size="middle"
        rowKey="id"
        loading={!data && !failed}
        dataSource={data ?? []}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        locale={{ emptyText: <Empty action={<Button onClick={openNew}>Yeni dağıtım</Button>}>Henüz dağıtım yapılmadı.</Empty> }}
        expandable={{
          expandedRowKeys: expanded,
          onExpandedRowsChange: setExpanded,
          expandedRowRender: (job) => (
            <Table<DeploymentTarget>
              size="small"
              rowKey="computerId"
              dataSource={[...job.targetComputers].sort((a, b) => a.hostname.localeCompare(b.hostname, 'tr', { numeric: true }))}
              pagination={{ pageSize: 20, hideOnSinglePage: true }}
              columns={[
                { title: 'Bilgisayar', dataIndex: 'hostname' },
                { title: 'IP adresi', render: (_, t) => <span className="num">{t.ipAddress ?? '—'}</span> },
                { title: 'Durum', render: (_, t) => <TargetStatus target={t} /> },
                { title: 'Ayrıntı', render: (_, t) => <TargetMessage target={t} /> },
              ]}
            />
          ),
        }}
        columns={[
          {
            title: 'Yazılım',
            render: (_, j) => (
              <>
                <span className="cell-main">{j.softwareName} {j.version}</span>
                <span className="cell-sub num" style={{ whiteSpace: 'nowrap' }}>{j.jobNumber}</span>
              </>
            ),
          },
          { title: 'İşlem', render: (_, j) => (j.action === 'CopyOnly' ? 'Kopyalama' : 'Kurulum') },
          { title: 'Tamamlanan', render: (_, j) => <span className="num">{j.successCount} / {j.totalTargets}</span> },
          { title: 'Durum', render: (_, j) => <JobStatus job={j} /> },
          { title: 'Başlatıldı', width: 170, render: (_, j) => formatDateTime(j.createdAt) },
          {
            width: 80,
            align: 'right',
            render: (_, j) => (
              <Popconfirm
                title="Dağıtım silinsin mi?"
                description="Henüz başlamamış bilgisayarlarda iptal edilir."
                okText="Sil"
                cancelText="Vazgeç"
                onConfirm={() => remove(j)}
              >
                <Button>Sil</Button>
              </Popconfirm>
            ),
          },
        ]}
      />

      <Modal
        title="Yeni dağıtım"
        open={creating}
        okText="Dağıtımı başlat"
        cancelText="Vazgeç"
        confirmLoading={saving}
        destroyOnHidden
        onCancel={close}
        onOk={form.submit}
      >
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          preserve={false}
          initialValues={{ packageId, action: INSTALL, targetComputerIds: [] }}
          onFinish={create}
        >
          <Form.Item
            name="packageId"
            label="Paket"
            extra={packages.data && deployable.length === 0 ? 'Önce Paketler sayfasından bir paket yükleyin.' : undefined}
            rules={[{ required: true, message: 'Dağıtılacak paketi seçin.' }]}
          >
            <Select
              showSearch={{ optionFilterProp: 'label' }}
              placeholder="Seçin"
              options={deployable.map((p) => ({ value: p.id, label: `${p.softwareName} ${p.version} (${p.fileName})` }))}
            />
          </Form.Item>
          <Form.Item name="action" label="İşlem">
            <Radio.Group
              options={[
                { value: INSTALL, label: 'Sessizce kur' },
                { value: COPY_ONLY, label: 'Yalnızca dosyayı kopyala' },
              ]}
            />
          </Form.Item>
          <Form.Item label="Bilgisayarlar" required>
            <Form.Item name="targetComputerIds" noStyle rules={[{ required: true, message: 'En az bir bilgisayar seçin.' }]}>
              <Select
                mode="multiple"
                maxTagCount={6}
                showSearch={{ optionFilterProp: 'label' }}
                placeholder="Seçin"
                options={targets.map((c) => ({
                  value: c.id,
                  label: c.status === 'Online' ? c.hostname : `${c.hostname} (çevrimdışı)`,
                }))}
              />
            </Form.Item>
            <Button
              type="link"
              style={{ padding: 0 }}
              disabled={targets.length === 0}
              onClick={() => form.setFieldValue('targetComputerIds', targets.map((c) => c.id))}
            >
              Tümünü seç ({targets.length})
            </Button>
          </Form.Item>
          <Form.Item name="description" label="Not">
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  );
};
