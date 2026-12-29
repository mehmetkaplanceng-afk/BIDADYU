import React, { useMemo } from 'react';
import { Button } from 'antd';
import {
  CheckOutlined,
  CustomerServiceOutlined,
  DesktopOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { ApproveButton } from '../components/ApproveButton';
import { Empty, Loading, Page } from '../components/Page';
import { Status, TicketStatus } from '../components/Status';
import { Counter } from '../components/ui/Counter';
import { JobProgress, SoftwareIcon } from '../components/ui/bits';
import { Bars, Columns, Donut } from '../components/visuals/Charts';
import { useAuthConfig } from '../hooks/useAuthConfig';
import { useData } from '../hooks/useData';
import { usePermissions } from '../hooks/usePermissions';
import { isRecent, jobSummary } from '../lib/deployments';
import { byName, formatDateTime, formatOs, parseUtc, plainText, timeAgo } from '../lib/format';
import { CATEGORIES, isLow, licenseProblem, warrantySoon } from '../lib/inventory';
import { setPreferences, usePreferences } from '../lib/preferences';

const DAYS = 14;

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 5) return 'İyi geceler';
  if (hour < 12) return 'Günaydın';
  return hour < 18 ? 'İyi günler' : 'İyi akşamlar';
};

interface TileProps {
  label: string;
  /** Veri alınamadıysa null: sıfır yazmak yanıltıcı olur */
  value: number | null;
  detail: string;
  href: string;
  icon: React.ReactNode;
  tone: 'ok' | 'wait' | 'info' | 'accent';
}

const Tile: React.FC<TileProps> = ({ label, value, detail, href, icon, tone }) => (
  <a className={`tile tile-${tone}`} href={href}>
    <span className="tile-icon">{icon}</span>
    <span className="tile-label">{label}</span>
    <strong>{value === null ? '—' : <Counter value={value} />}</strong>
    <small>{value === null ? 'Bilgi alınamadı' : detail}</small>
  </a>
);

const Card: React.FC<{ title: string; link?: [string, string]; className?: string; children: React.ReactNode }> = ({
  title,
  link,
  className = '',
  children,
}) => (
  <section className={`card ${className}`}>
    <div className="card-head">
      <h2>{title}</h2>
      {link && <a href={link[1]}>{link[0]}</a>}
    </div>
    {children}
  </section>
);

export const OverviewPage: React.FC = () => {
  const { user, tickets, computers, deployments, packages, software, assets, stock, licenses, onChangeEmail } = useData();
  const { canOperate, isSuperAdmin } = usePermissions();
  const { guideDone } = usePreferences();
  const config = useAuthConfig();
  const emailNotSetUp = isSuperAdmin && config?.passwordResetEnabled === false;

  const all = computers.data;
  const count = (status: string) => all?.filter((c) => c.status === status).length ?? 0;
  const pending = (all ?? []).filter((c) => c.status === 'Pending').sort((a, b) => byName(a.hostname, b.hostname));
  const jobs = useMemo(() => (deployments.data ?? []).map((job) => ({ job, sum: jobSummary(job) })), [deployments.data]);
  const failedJobs = jobs.filter(({ job, sum }) => sum.failed > 0 && isRecent(job));
  const running = jobs.filter(({ sum }) => !sum.done);

  const systems = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of computers.data ?? []) counts.set(formatOs(c.osVersion), (counts.get(formatOs(c.osVersion)) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [computers.data]);

  const results = useMemo(() => {
    const totals = { success: 0, failed: 0, open: 0 };
    for (const { sum } of jobs) {
      totals.success += sum.success;
      totals.failed += sum.failed;
      totals.open += sum.active + sum.waiting;
    }
    return totals;
  }, [jobs]);

  const days = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const list = Array.from({ length: DAYS }, (_, i) => {
      const date = new Date(today);
      date.setDate(today.getDate() - (DAYS - 1 - i));
      return { date, value: 0 };
    });
    for (const t of tickets.all ?? []) {
      const day = parseUtc(t.createdAt).setHours(0, 0, 0, 0);
      const slot = list.find((d) => d.date.getTime() === day);
      if (slot) slot.value++;
    }
    return list;
  }, [tickets.all]);
  // Yüklenen talepler dönemi tümüyle kapsamıyorsa grafik eksik olurdu
  const oldest = tickets.all?.at(-1);
  const daysComplete = tickets.remaining === 0 || (!!oldest && parseUtc(oldest.createdAt) < days[0].date);

  const steps = [
    {
      done: (all ?? []).some((c) => c.isApproved),
      title: 'Bilgisayarları bağlayın',
      text: 'Agent programını bilgisayarda çalıştırın, sonra gelen kaydı onaylayın.',
      href: '#bilgisayarlar',
    },
    {
      done: (packages.data ?? []).some((p) => p.fileSizeBytes > 0),
      title: 'Kurulum dosyasını yükleyin',
      text: 'Kurmak istediğiniz programın .msi, .exe veya .zip dosyasını ekleyin.',
      href: '#paketler?yeni=1',
    },
    {
      done: jobs.length > 0,
      title: 'Bilgisayarlara gönderin',
      text: 'Paketi ve bilgisayarları seçin; kurulum kullanıcıya soru sormadan yapılır.',
      href: '#dagitimlar?yeni=1',
    },
  ];

  const failed = tickets.failed || computers.failed || deployments.failed || packages.failed || software.failed;
  const loading = !failed && (tickets.loading || !all || !packages.data || (canOperate && !deployments.data));
  const openTickets = (tickets.all ?? []).filter((t) => t.status !== 'Completed').slice(0, 5);
  const lowStock = (stock.data ?? []).filter(isLow);
  const licenseIssues = (licenses.data ?? []).filter((l) => licenseProblem(l));
  const warrantyCount = (assets.data ?? []).filter(warrantySoon).length;
  const inventory = CATEGORIES.map((c) => ({ ...c, count: (assets.data ?? []).filter((a) => a.category === c.value && a.status !== 'Retired').length }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const attention = lowStock.length + licenseIssues.length + warrantyCount + pending.length + failedJobs.length + (emailNotSetUp ? 1 : 0) + (user.email ? 0 : 1);
  const today = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' });

  return (
    <Page
      title={`${greeting()}, ${user.firstName || user.username}`}
      description={today}
      failed={failed}
      updatedAt={computers.updatedAt}
      onRetry={() => [tickets, computers, deployments, packages, software, assets, stock, licenses].forEach((r) => void r.reload())}
      actions={
        canOperate && (
          <>
            <Button icon={<UploadOutlined />} href="#paketler?yeni=1">Paket yükle</Button>
            <Button type="primary" icon={<SendOutlined />} href="#dagitimlar?yeni=1">Program kur</Button>
          </>
        )
      }
    >
      {loading ? (
        <Loading rows={8} />
      ) : (
        <>
          <div className="tiles">
            <Tile
              label="Çevrimiçi bilgisayar"
              value={all && count('Online')}
              detail={`${all?.length ?? 0} kayıtlı, ${count('Offline')} çevrimdışı`}
              href="#bilgisayarlar?durum=Online"
              icon={<DesktopOutlined />}
              tone="ok"
            />
            <Tile
              label="Bekleyen talep"
              value={tickets.all && tickets.counts.Pending}
              detail={`${tickets.counts.InProgress} talep ile ilgileniliyor`}
              href="#talepler?durum=Pending"
              icon={<CustomerServiceOutlined />}
              tone="wait"
            />
            <Tile
              label="Onay bekleyen bilgisayar"
              value={all && pending.length}
              detail={pending.length ? 'Onaylanınca yönetilebilir' : 'Bekleyen kayıt yok'}
              href="#bilgisayarlar?durum=Pending"
              icon={<SafetyCertificateOutlined />}
              tone="accent"
            />
            {canOperate && (
              <Tile
                label="Süren dağıtım"
                value={deployments.data && running.length}
                detail={failedJobs.length ? `Son 7 günde ${failedJobs.length} dağıtımda hata` : 'Son 7 günde hata yok'}
                href="#dagitimlar"
                icon={<SendOutlined />}
                tone="info"
              />
            )}
          </div>

          <div className="grid-main">
            <Card title="Müdahale gerekenler">
              {attention === 0 && !failed && <Empty art="done">Bekleyen iş yok.</Empty>}
              <ul className="rows">
                {pending.slice(0, 4).map((c) => (
                  <li key={c.id}>
                    <Status tone="wait">Onay</Status>
                    <a href={`#bilgisayarlar?ac=${c.id}`}>{c.hostname}<small className="mono">{c.ipAddress ?? 'IP yok'}</small></a>
                    <ApproveButton computer={c} onDone={computers.reload} />
                  </li>
                ))}
                {pending.length > 4 && (
                  <li><a href="#bilgisayarlar?durum=Pending">Onay bekleyen {pending.length - 4} bilgisayar daha</a></li>
                )}
                {failedJobs.slice(0, 4).map(({ job, sum }) => (
                  <li key={job.id}>
                    <Status tone="bad">Hata</Status>
                    <a href={`#dagitimlar?takip=${job.id}`}>
                      {job.softwareName} {job.version}
                      <small>{sum.failed} bilgisayara kurulamadı</small>
                    </a>
                    <Button href={`#dagitimlar?takip=${job.id}`}>Nedenine bak</Button>
                  </li>
                ))}
                {lowStock.length > 0 && (
                  <li>
                    <Status tone="wait">Stok</Status>
                    <a href="#stok?durum=az">
                      {lowStock.length} malzeme alt sınırda veya bitti
                      <small>{lowStock.slice(0, 3).map((s) => s.name).join(', ')}{lowStock.length > 3 && ` ve ${lowStock.length - 3} malzeme daha`}</small>
                    </a>
                  </li>
                )}
                {licenseIssues.slice(0, 3).map((l) => (
                  <li key={l.id}>
                    <Status tone="wait">Lisans</Status>
                    <a href={`#lisanslar?ac=${l.id}`}>{l.name}<small>{licenseProblem(l)}</small></a>
                  </li>
                ))}
                {licenseIssues.length > 3 && <li><a href="#lisanslar">Dikkat isteyen {licenseIssues.length - 3} lisans daha</a></li>}
                {warrantyCount > 0 && (
                  <li>
                    <Status tone="wait">Garanti</Status>
                    <a href="#envanter?garanti=yakin">{warrantyCount} demirbaşın garantisi 30 gün içinde bitiyor<small>Arızalı olanları garanti bitmeden servise gönderin</small></a>
                  </li>
                )}
                {emailNotSetUp && (
                  <li>
                    <Status tone="wait">Ayar</Status>
                    <span>E-posta gönderimi ayarlanmamış<small>Kullanıcılar şifrelerini sıfırlayamaz</small></span>
                    <Button href="#ayarlar?bolum=eposta">Ayarla</Button>
                  </li>
                )}
                {!user.email && (
                  <li>
                    <Status tone="wait">Hesap</Status>
                    <span>Hesabınızda e-posta adresi yok<small>Şifrenizi unutursanız sıfırlayamazsınız</small></span>
                    <Button onClick={onChangeEmail}>E-posta ekle</Button>
                  </li>
                )}
              </ul>
            </Card>

            <div className="stack">
            <Card title="Bilgisayarların durumu">
              {all?.length ? (
                <Donut
                  unit="bilgisayar"
                  slices={[
                    { key: 'on', label: 'Çevrimiçi', value: count('Online'), color: 'var(--ok-mark)', href: '#bilgisayarlar?durum=Online' },
                    { key: 'off', label: 'Çevrimdışı', value: count('Offline'), color: 'var(--idle-mark)', href: '#bilgisayarlar?durum=Offline' },
                    { key: 'wait', label: 'Onay bekleyen', value: pending.length, color: 'var(--wait-mark)', href: '#bilgisayarlar?durum=Pending' },
                  ]}
                />
              ) : (
                <Empty art="computers">{all ? 'Agent çalıştırılan bilgisayarlar burada görünür.' : 'Bilgi alınamadı.'}</Empty>
              )}
            </Card>
            {systems.length > 0 && (
              <Card title="İşletim sistemleri">
                <Bars
                  unit="bilgisayar"
                  bars={systems.map(([name, value]) => ({ key: name, label: name === '—' ? 'Bilinmiyor' : name, value, href: `#bilgisayarlar?os=${encodeURIComponent(name)}` }))}
                />
              </Card>
            )}
            </div>
          </div>

          {canOperate && !failed && !guideDone && steps.some((s) => !s.done) && (
            <section className="card guide">
              <div className="card-head">
                <h2>Uzaktan program kurmak için</h2>
                <Button type="link" onClick={() => setPreferences({ guideDone: true })}>Bunu gizle</Button>
              </div>
              <ol className="steps">
                {steps.map((s, i) => (
                  <li key={s.title} className={s.done ? 'done' : undefined}>
                    <span className="step-mark">{s.done ? <CheckOutlined aria-label="Tamamlandı" /> : i + 1}</span>
                    <div>
                      <a href={s.href}>{s.title}</a>
                      <span className="cell-sub">{s.text}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <div className="grid-even">
            <Card title="Açık talepler" link={['Tümü', '#talepler']}>
              {!tickets.all && <p className="board-none">Bilgi alınamadı.</p>}
              {tickets.all && openTickets.length === 0 && <Empty art="tickets">Açık talep yok.</Empty>}
              <ul className="rows">
                {openTickets.map((t) => (
                  <li key={t.id}>
                    <a href={`#talepler?ac=${t.id}`}>{plainText(t.title)}<small className="one-line">{t.message}</small></a>
                    <span className="rows-side"><TicketStatus status={t.status} /><small title={formatDateTime(t.createdAt)}>{timeAgo(t.createdAt)}</small></span>
                  </li>
                ))}
              </ul>
            </Card>
            {canOperate && (
              <Card title="Son dağıtımlar" link={['Tümü', '#dagitimlar']}>
                {!deployments.data && <p className="board-none">Bilgi alınamadı.</p>}
                {deployments.data && jobs.length === 0 && <Empty art="deployments">Henüz dağıtım yapılmadı.</Empty>}
                <ul className="rows">
                  {jobs.slice(0, 5).map(({ job, sum }) => (
                    <li key={job.id}>
                      <SoftwareIcon name={job.softwareName} size={32} />
                      <a href={`#dagitimlar?takip=${job.id}`}>
                        {job.softwareName} {job.version}
                        <small title={formatDateTime(job.createdAt)}>{timeAgo(job.createdAt)}</small>
                      </a>
                      <span className="rows-progress">
                        <JobProgress {...sum} label={`${sum.success} başarılı, ${sum.failed} başarısız, ${sum.total - sum.finished} bekleyen`} />
                        <small className="num">{sum.finished} / {sum.total}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>

          <div className="grid-three">
            {inventory.length > 0 && (
              <Card title="Envanter" link={['Tümü', '#envanter']}>
                <Bars unit="demirbaş" bars={inventory.map((c) => ({ key: c.value, label: c.label, value: c.count, href: `#envanter?kategori=${c.value}` }))} />
              </Card>
            )}
            {daysComplete && !!tickets.all?.length && (
              <Card title="Gelen talepler, son 14 gün">
                <Columns days={days} unit="talep" />
              </Card>
            )}
            {canOperate && results.success + results.failed > 0 && (
              <Card title="Kurulum sonuçları">
                <Donut
                  unit="kurulum"
                  slices={[
                    { key: 'ok', label: 'Başarılı', value: results.success, color: 'var(--ok-mark)' },
                    { key: 'bad', label: 'Başarısız', value: results.failed, color: 'var(--bad-mark)' },
                    { key: 'open', label: 'Bekleyen', value: results.open, color: 'var(--idle-mark)' },
                  ]}
                />
              </Card>
            )}
            <Card title="Program kataloğu">
              <dl className="figures">
                <div><dt>Yazılım</dt><dd><a href="#yazilimlar">{software.data ? <Counter value={software.data.length} /> : '—'}</a></dd></div>
                <div><dt>Paket</dt><dd><a href="#paketler">{packages.data ? <Counter value={packages.data.length} /> : '—'}</a></dd></div>
              </dl>
            </Card>
          </div>
        </>
      )}
    </Page>
  );
};
