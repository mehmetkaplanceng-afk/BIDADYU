import type { Computer, Deployment, DeploymentTarget } from '../services/types';
import { parseUtc } from './format';

export type Activity = 'online' | 'offline' | 'pending' | 'downloading' | 'installing' | 'error' | 'success';

export interface LatestTarget {
  job: Deployment;
  target: DeploymentTarget;
}

const WEEK = 7 * 24 * 60 * 60 * 1000;

export const isActive = (t: DeploymentTarget) => t.status === 'Downloading' || t.status === 'Installing';
export const isFinished = (t: DeploymentTarget) =>
  ['Success', 'Failed', 'Timeout', 'Cancelled', 'Skipped'].includes(t.status);
export const isRecent = (d: Deployment) => Date.now() - parseUtc(d.createdAt).getTime() < WEEK;

/** Bilgisayar başına süren işlem, yoksa en son dağıtım. Sunucu dağıtımları yeniden eskiye sıralar. */
export const latestTargets = (jobs: Deployment[]) => {
  const result = new Map<string, LatestTarget>();
  for (const job of jobs) {
    for (const target of job.targetComputers) {
      const known = result.get(target.computerId);
      if (!known || (isActive(target) && !isActive(known.target))) result.set(target.computerId, { job, target });
    }
  }
  return result;
};

export const activityOf = (computer: Computer, latest?: LatestTarget): Activity => {
  if (computer.status === 'Pending') return 'pending';
  if (computer.status !== 'Online') return 'offline';
  if (latest?.target.status === 'Downloading') return 'downloading';
  if (latest?.target.status === 'Installing') return 'installing';
  if (latest?.target.status === 'Failed' && isRecent(latest.job)) return 'error';
  return 'online';
};

/** Tamamlanma ve başarı ayrı oranlardır: başarısız biten bilgisayar da tamamlanmış sayılır. */
export const jobSummary = (job: Deployment) => {
  const total = job.targetComputers.length;
  const count = (test: (t: DeploymentTarget) => boolean) => job.targetComputers.filter(test).length;
  const success = count((t) => t.status === 'Success');
  const finished = count(isFinished);
  const active = count(isActive);
  return {
    total,
    success,
    failed: finished - success,
    active,
    waiting: total - finished - active,
    finished,
    done: total > 0 && finished === total,
    completion: total ? Math.round((finished / total) * 100) : 0,
    successRate: finished ? Math.round((success / finished) * 100) : null,
  };
};
