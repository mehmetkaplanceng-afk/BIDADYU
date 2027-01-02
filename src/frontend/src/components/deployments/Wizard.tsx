import React, { useState } from 'react';
import { Alert, Button, Checkbox, Input, Radio, Segmented, Steps, Table, message } from 'antd';
import { CopyOutlined, SearchOutlined, SendOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useData } from '../../hooks/useData';
import { useRoute } from '../../hooks/useHash';
import { useIsMobile } from '../../hooks/useIsMobile';
import { byName, formatSize, matches } from '../../lib/format';
import api, { errorText } from '../../services/api';
import type { Computer } from '../../services/types';
import { takeTargets } from '../computers/deployTo';
import { Empty, Loading, Page } from '../Page';
import { ComputerStatus } from '../Status';
import { SoftwareIcon } from '../ui/bits';
import { ComputerArt } from '../visuals/ComputerArt';

const ACTIONS = [
  {
    value: 1,
    title: 'Sessizce kur',
    text: 'Program arka planda kurulur, bilgisayarı kullanan kişiye soru sorulmaz.',
    icon: <ThunderboltOutlined />,
  },
  {
    value: 5,
    title: 'Yalnızca dosyayı kopyala',
    text: 'Dosya bilgisayara kopyalanır, kurulum başlatılmaz. Zip dosyaları açılır.',
    icon: <CopyOutlined />,
  },
];

const STEPS = ['Paket', 'İşlem', 'Bilgisayarlar', 'Kontrol'];

export const Wizard: React.FC = () => {
  const { packages, computers, deployments } = useData();
  const { params } = useRoute();
  const mobile = useIsMobile();
  const [packageId, setPackageId] = useState(params.get('paket'));
  const [action, setAction] = useState(1);
  const [chosen, setChosen] = useState<string[]>(() => (params.get('hedef') === 'secili' ? takeTargets() : []));
  const [note, setNote] = useState('');
  const [step, setStep] = useState(packageId ? 1 : 0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'Online' | 'Offline'>('all');
  const [view, setView] = useState<'table' | 'cards'>(mobile ? 'cards' : 'table');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deployable = (packages.data ?? []).filter((p) => p.fileSizeBytes > 0).sort((a, b) => byName(a.softwareName, b.softwareName));
  const pkg = deployable.find((p) => p.id === packageId);
  const approved = (computers.data ?? []).filter((c) => c.isApproved).sort((a, b) => byName(a.hostname, b.hostname));
  const targets = approved.filter((c) => chosen.includes(c.id));
  const offline = targets.filter((c) => c.status !== 'Online').length;
  const limited = action === 1 ? targets.filter((c) => c.canInstall === false) : [];
  const foundPackages = deployable.filter((p) => matches(p.softwareName, search) || matches(p.fileName, search));
  const foundComputers = approved.filter(
    (c) => (status === 'all' || c.status === status) && (matches(c.hostname, search) || matches(c.ipAddress, search)),
  );
  const ready = [!!pkg, true, targets.length > 0, true];

  const go = (next: number) => {
    setSearch('');
    setError(null);
    setStep(next);
  };

  const start = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await api.post('/Deployments', {
        packageId: pkg!.id,
        softwareId: pkg!.softwareId,
        softwareVersionId: pkg!.softwareVersionId,
        action,
        targetComputerIds: targets.map((c) => c.id),
        description: note.trim() || null,
      });
      await deployments.reload();
      message.success('Dağıtım başlatıldı.');
      // Geri tuşu sihirbazı yeniden açmasın
      window.location.replace(`#dagitimlar?takip=${res.data.id}`);
    } catch (err) {
      setError(errorText(err, 'Dağıtım başlatılamadı.'));
      setSaving(false);
    }
  };

  const toggle = (c: Computer) => setChosen((ids) => (ids.includes(c.id) ? ids.filter((id) => id !== c.id) : [...ids, c.id]));
  const add = (list: Computer[]) => setChosen((ids) => [...new Set([...ids, ...list.map((c) => c.id)])]);

  return (
    <Page title="Yeni dağıtım" description="Programı seçin, bilgisayarları işaretleyin ve başlatın" failed={packages.failed || computers.failed} updatedAt={computers.updatedAt}>
      <Steps
        className="wizard-steps"
        responsive={false}
        titlePlacement={mobile ? 'vertical' : 'horizontal'}
        size={mobile ? 'small' : 'default'}
        current={step}
        onChange={(next) => (next < step || ready.slice(0, next).every(Boolean)) && go(next)}
        items={STEPS.map((title, i) => ({ title, disabled: i > step && !ready.slice(0, i).every(Boolean) }))}
      />

      <div className="card wizard" key={step}>
        {step === 0 && (
          <>
            <h2>Hangi program kurulacak?</h2>
            {!packages.data && !packages.failed && <Loading />}
            {packages.data && deployable.length === 0 && (
              <Empty art="packages" action={<Button type="primary" href="#paketler?yeni=1">Paket yükle</Button>}>Önce bir kurulum dosyası yükleyin.</Empty>
            )}
            {deployable.length > 0 && (
              <>
                <Input allowClear prefix={<SearchOutlined />} placeholder="Program veya dosya ara" aria-label="Paket ara" value={search} onChange={(e) => setSearch(e.target.value)} />
                <Radio.Group className="choices" value={packageId} onChange={(e) => setPackageId(e.target.value)}>
                  {foundPackages.map((p) => (
                    <Radio key={p.id} value={p.id} className="choice">
                      <SoftwareIcon name={p.softwareName} />
                      <span>
                        <strong>{p.softwareName} {p.version}</strong>
                        <small>{p.fileName}, {formatSize(p.fileSizeBytes)}</small>
                      </span>
                      <code>{p.silentInstallArgs}</code>
                    </Radio>
                  ))}
                </Radio.Group>
                {foundPackages.length === 0 && <Empty>Aramayla eşleşen paket yok.</Empty>}
              </>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <h2>Dosyayla ne yapılacak?</h2>
            <Radio.Group className="choices choices-two" value={action} onChange={(e) => setAction(e.target.value)}>
              {ACTIONS.map((a) => (
                <Radio key={a.value} value={a.value} className="choice">
                  <span className="choice-icon">{a.icon}</span>
                  <span>
                    <strong>{a.title}</strong>
                    <small>{a.text}</small>
                  </span>
                </Radio>
              ))}
            </Radio.Group>
          </>
        )}

        {step === 2 && (
          <>
            <h2>Hangi bilgisayarlara gönderilecek?</h2>
            {computers.data && approved.length === 0 ? (
              <Empty art="computers" action={<Button href="#bilgisayarlar?durum=Pending">Onay bekleyenlere bak</Button>}>Onaylanmış bilgisayar yok.</Empty>
            ) : (
              <>
                <div className="toolbar">
                  <Input allowClear className="toolbar-search" prefix={<SearchOutlined />} placeholder="Ad veya IP ara" aria-label="Bilgisayar ara" value={search} onChange={(e) => setSearch(e.target.value)} />
                  <Segmented
                    aria-label="Duruma göre süz"
                    value={status}
                    onChange={setStatus}
                    options={[{ value: 'all', label: 'Tümü' }, { value: 'Online', label: 'Çevrimiçi' }, { value: 'Offline', label: 'Çevrimdışı' }]}
                  />
                  <Segmented aria-label="Görünüm" value={view} onChange={setView} options={[{ value: 'table', label: 'Liste' }, { value: 'cards', label: 'Kart' }]} />
                </div>
                <div className="pick-bar">
                  <strong aria-live="polite">{targets.length} bilgisayar seçildi</strong>
                  <Button type="link" onClick={() => add(foundComputers)}>Listelenenleri seç ({foundComputers.length})</Button>
                  <Button type="link" onClick={() => add(approved.filter((c) => c.status === 'Online'))}>Çevrimiçi olanları seç</Button>
                  <Button type="link" disabled={targets.length === 0} onClick={() => setChosen([])}>Seçimi temizle</Button>
                </div>
                {view === 'table' ? (
                  <Table<Computer>
                    size="small"
                    rowKey="id"
                    dataSource={foundComputers}
                    pagination={{ pageSize: 15, hideOnSinglePage: true, showSizeChanger: false }}
                    rowSelection={{ selectedRowKeys: chosen, preserveSelectedRowKeys: true, onChange: (keys) => setChosen(keys as string[]) }}
                    onRow={(c) => ({ onClick: () => toggle(c), style: { cursor: 'pointer' } })}
                    columns={[
                      { title: 'Bilgisayar', render: (_, c) => <span className="cell-main">{c.hostname}</span> },
                      { title: 'IP adresi', render: (_, c) => <span className="mono">{c.ipAddress ?? '—'}</span> },
                      { title: 'Durum', render: (_, c) => <ComputerStatus status={c.status} /> },
                    ]}
                  />
                ) : (
                  <div className="pick-cards">
                    {foundComputers.slice(0, 120).map((c) => (
                      <label key={c.id} className="pick-card" data-selected={chosen.includes(c.id) || undefined}>
                        <Checkbox checked={chosen.includes(c.id)} onChange={() => toggle(c)} />
                        <ComputerArt state={c.status === 'Online' ? 'online' : 'offline'} size={64} decorative />
                        <strong>{c.hostname}</strong>
                        <ComputerStatus status={c.status} />
                      </label>
                    ))}
                    {foundComputers.length > 120 && <p>İlk 120 bilgisayar gösteriliyor. Aramayı daraltın veya listeye geçin.</p>}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {step === 3 && pkg && (
          <>
            <h2>Kontrol edip başlatın</h2>
            <div className="review">
              <SoftwareIcon name={pkg.softwareName} size={52} />
              <p>
                <strong>{pkg.softwareName} {pkg.version}</strong>, <strong>{targets.length} bilgisayara</strong>{' '}
                {action === 5 ? 'kopyalanacak' : 'kurulacak'}.
              </p>
            </div>
            <dl className="facts">
              <dt>Dosya</dt>
              <dd>{pkg.fileName}, {formatSize(pkg.fileSizeBytes)}</dd>
              <dt>İşlem</dt>
              <dd>{ACTIONS.find((a) => a.value === action)!.title}</dd>
              {action === 1 && (<><dt>Parametreler</dt><dd className="mono">{pkg.silentInstallArgs || '—'}</dd></>)}
              <dt>Bağlantı</dt>
              <dd>{targets.length - offline} çevrimiçi, {offline} çevrimdışı</dd>
              <dt>Bilgisayarlar</dt>
              <dd>{targets.slice(0, 12).map((c) => c.hostname).join(', ')}{targets.length > 12 && ` ve ${targets.length - 12} bilgisayar daha`}</dd>
            </dl>
            {offline > 0 && (
              <Alert type="warning" showIcon title={`${offline} bilgisayar çevrimdışı. İşlem onlarda bağlandıklarında başlayacak.`} />
            )}
            {limited.length > 0 && (
              <Alert
                type="warning"
                showIcon
                title={`${limited.length} bilgisayarda program kurma hizmeti yok`}
                description={`Yönetici izni isteyen programlar bunlarda kurulamaz: ${limited.slice(0, 8).map((c) => c.hostname).join(', ')}${limited.length > 8 ? ' ve diğerleri' : ''}`}
              />
            )}
            <label className="field">
              <span>Not (isteğe bağlı)</span>
              <Input.TextArea autoSize={{ minRows: 2 }} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </>
        )}
        {error && <Alert type="error" showIcon title={error} />}
      </div>

      <div className="wizard-bar">
        <Button href="#dagitimlar">Vazgeç</Button>
        <span>
          {step > 0 && <Button onClick={() => go(step - 1)} disabled={saving}>Geri</Button>}
          {step < 3 ? (
            <Button type="primary" disabled={!ready[step]} onClick={() => go(step + 1)}>Devam et</Button>
          ) : (
            <Button type="primary" icon={<SendOutlined />} loading={saving} disabled={!pkg || targets.length === 0} onClick={start}>
              {targets.length} bilgisayarda başlat
            </Button>
          )}
        </span>
      </div>
    </Page>
  );
};
