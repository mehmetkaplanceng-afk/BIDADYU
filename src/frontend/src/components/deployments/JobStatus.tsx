import React from 'react';
import { jobSummary } from '../../lib/deployments';
import type { Deployment } from '../../services/types';
import { Status } from '../Status';

export const JobStatus: React.FC<{ job: Deployment }> = ({ job }) => {
  const s = jobSummary(job);
  if (s.total === 0) return <Status tone="idle">Hedef kalmadı</Status>;
  if (s.done) return s.failed ? <Status tone="bad">{s.failed} başarısız</Status> : <Status tone="ok">Tamamlandı</Status>;
  if (s.active) return <Status tone="busy">Sürüyor</Status>;
  return <Status tone="wait">{s.finished ? 'Kalanlar bekleniyor' : 'Bekliyor'}</Status>;
};
