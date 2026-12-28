export interface Ticket {
  id: string;
  title: string;
  message: string;
  /** Info: program talebi, Warning: arıza kaydı */
  type: string;
  /** Talebin geldiği bilgisayar */
  entityId: string | null;
  status: 'Pending' | 'InProgress' | 'Completed';
  createdAt: string;
}

export interface Computer {
  id: string;
  hostname: string;
  macAddress: string | null;
  ipAddress: string | null;
  osVersion: string | null;
  status: string;
  agentId: string | null;
  isApproved: boolean;
  agentVersion: string | null;
  lastSeen: string | null;
}

export interface InstalledSoftware {
  id: string;
  softwareName: string;
  publisher: string | null;
  version: string | null;
}

export interface SoftwareVersion {
  id: string;
  version: string;
  isCurrent: boolean;
}

export interface Software {
  id: string;
  name: string;
  publisher: string | null;
  description: string | null;
  versions: SoftwareVersion[];
}

export interface Package {
  id: string;
  fileName: string;
  softwareId: string | null;
  softwareVersionId: string;
  softwareName: string;
  version: string;
  silentInstallArgs: string | null;
  sha256Hash: string;
  fileSizeBytes: number;
  createdAt: string;
}

export interface DeploymentTarget {
  computerId: string;
  hostname: string;
  ipAddress: string | null;
  status: string;
  message: string | null;
  lastSeen: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface Deployment {
  id: string;
  jobNumber: string;
  softwareName: string;
  version: string;
  action: string;
  totalTargets: number;
  successCount: number;
  failedCount: number;
  createdAt: string;
  targetComputers: DeploymentTarget[];
}

export interface User {
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  roles: string[];
  mustChangePassword: boolean;
}

/** Kullanıcılar sayfasındaki hesap */
export interface Account {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  lastLoginAt: string | null;
  mustChangePassword: boolean;
  roles: string[];
}
