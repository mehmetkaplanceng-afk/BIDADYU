import React from 'react';
import { Button, Spin } from 'antd';
import { CheckOutlined } from '@ant-design/icons';
import { Page } from '../components/Page';
import { useAuthConfig } from '../hooks/useAuthConfig';
import { usePermissions } from '../hooks/usePermissions';
import { useResource } from '../hooks/useResource';
import type { TicketActions } from '../hooks/useTickets';
import { parseUtc } from '../lib/format';
import type { Computer, Deployment, Package, User } from '../services/types';

interface Props {
  user: User;
  tickets: TicketActions;
  onChangeEmail: () => void;
}

const WEEK = 7 * 24 * 60 * 60 * 1000;

export const OverviewPage: React.FC<Props> = ({ user, tickets, onChangeEmail }) => {
  const { canOperate, isSuperAdmin } = usePermissions();
  const computers = useResource<Computer[]>('/Computers', 15_000);
  const deployments = useResource<Deployment[]>(canOperate ? '/Deployments' : null, 15_000);
  const config = useAuthConfig();
  const emailNotSetUp = isSuperAdmin && config?.passwordResetEnabled === false;
  const packages = useResource<Package[]>('/Packages');

  const ready = !tickets.loading && [computers, packages, ...(canOperate ? [deployments] : [])].every((r) => r.data || r.failed);
  const all = computers.data ?? [];
  const pending = all.filter((c) => c.status === 'Pending').length;
  const online = all.filter((c) => c.status === 'Online').length;
  const failedJobs = (deployments.data ?? []).filter(
    (d) => d.failedCount > 0 && Date.now() - parseUtc(d.createdAt).getTime() < WEEK,
  );

  const steps = [
    {
      done: all.some((c) => c.isApproved),
      title: 'Bilgisayarları bağlayın',
      text: 'Agent programını bilgisayarda çalıştırın, sonra gelen kaydı onaylayın.',
      href: '#bilgisayarlar',
    },
    {
      done: (packages.data ?? []).some((p) => p.fileSizeBytes > 0),
      title: 'Kurulum dosyasını yükleyin',
      text: 'Kurmak istediğiniz programın .msi, .exe veya .zip dosyasını ekleyin.',
      href: '#paketler',
    },
    {
      done: (deployments.data ?? []).length > 0,
      title: 'Bilgisayarlara gönderin',
      text: 'Paketi ve bilgisayarları seçin; kurulum kullanıcıya soru sormadan yapılır.',
      href: '#dagitimlar',
    },
  ];
  const failed = tickets.failed || computers.failed || deployments.failed || packages.failed;
  const nothingToDo = tickets.waiting === 0 && pending === 0 && failedJobs.length === 0 && !!user.email && !emailNotSetUp;

  return (
    <Page
      title="Genel bakış"
      description={
        all.length > 0
          ? `${all.length} bilgisayar kayıtlı, ${online} tanesi şu anda çevrimiçi.`
          : 'Sizi bekleyen işler ve kısayollar'
      }
      failed={failed}
      actions={canOperate && <Button type="primary" href="#dagitimlar?yeni=1">Program kur</Button>}
    >
      {!ready ? (
        <Spin style={{ display: 'block', margin: '48px auto' }} />
      ) : (
        <>
          <section className="panel">
            <h2 className="section-title">Sizi bekleyenler</h2>
            {nothingToDo && !failed && <p className="empty">Bekleyen iş yok.</p>}
            <ul className="todo">
              {tickets.waiting > 0 && (
                <li>
                  {tickets.waiting} destek talebi yanıt bekliyor
                  <Button href="#talepler">Taleplere bak</Button>
                </li>
              )}
              {pending > 0 && (
                <li>
                  {pending} bilgisayar onay bekliyor
                  <Button href="#bilgisayarlar?durum=Pending">{canOperate ? 'İncele ve onayla' : 'Listeye bak'}</Button>
                </li>
              )}
              {failedJobs.slice(0, 5).map((d) => (
                <li key={d.id}>
                  {d.softwareName} {d.version}, {d.failedCount} bilgisayara kurulamadı
                  <Button href={`#dagitimlar?ac=${d.id}`}>Nedenine bak</Button>
                </li>
              ))}
              {emailNotSetUp && (
                <li>
                  E-posta gönderimi ayarlanmamış; kullanıcılar şifrelerini sıfırlayamaz
                  <Button href="#ayarlar">Ayarla</Button>
                </li>
              )}
              {!user.email && (
                <li>
                  Hesabınızda e-posta adresi yok; şifrenizi unutursanız sıfırlayamazsınız
                  <Button onClick={onChangeEmail}>E-posta ekle</Button>
                </li>
              )}
            </ul>
          </section>

          {canOperate && !failed && steps.some((s) => !s.done) && (
            <section className="panel">
              <h2 className="section-title">Uzaktan program kurmak için</h2>
              <ol className="steps">
                {steps.map((s, i) => (
                  <li key={s.href} className={s.done ? 'done' : undefined}>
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
        </>
      )}
    </Page>
  );
};
