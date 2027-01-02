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
  priority: 'Low' | 'Normal' | 'High' | 'Urgent';
  /** TICKET_CATEGORIES anahtarı; eski agent'ların taleplerinde null */
  category: string | null;
  /** Bildiren kişi; agent 1.9.0 öncesinde null */
  reporterName: string | null;
  reporterContact: string | null;
  assignedToId: string | null;
  assignedTo: string | null;
  assignedToMe: boolean;
  /** Personelin yazdığı iç notların sayısı */
  commentCount: number;
}

export interface TicketComment {
  id: string;
  text: string;
  userName: string;
  /** Durum veya sorumlu değişince kendiliğinden eklenen satır */
  isSystem: boolean;
  createdAt: string;
}

export interface Assignee {
  id: string;
  name: string;
  isMe: boolean;
}

export interface AssetInput {
  tag: string | null;
  category: string;
  name: string;
  serialNumber: string | null;
  status: string;
  location: string | null;
  department: string | null;
  assignedTo: string | null;
  ipAddress: string | null;
  supplier: string | null;
  /** YYYY-AA-GG */
  purchasedOn: string | null;
  warrantyEndsOn: string | null;
  notes: string | null;
  computerId: string | null;
}

export interface Asset extends AssetInput {
  id: string;
  hostname: string | null;
  createdAt: string;
}

export interface AssetEvent {
  id: string;
  kind: 'Created' | 'Changed' | 'Maintenance' | 'Note';
  text: string;
  userName: string;
  createdAt: string;
}

export interface StockItem {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  location: string | null;
  usedWith: string | null;
}

export interface StockMovement {
  id: string;
  change: number;
  reason: string | null;
  userName: string;
  createdAt: string;
}

export interface License {
  id: string;
  name: string;
  vendor: string | null;
  seats: number | null;
  expiresOn: string | null;
  installedName: string | null;
  notes: string | null;
  /** Kurulu olduğu bilgisayar sayısı; program adı girilmediyse null */
  used: number | null;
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
  /** Yönetici izni isteyen programları kurabilir mi? Agent 1.8.0 öncesinde null */
  canInstall: boolean | null;
  /** Onay bekliyorsa aynı adlı onaylı bilgisayarın durumu */
  sameName: 'Online' | 'Offline' | null;
  lastSeen: string | null;
  /** Donanım bilgisini agent 1.4.0 ve üstü gönderir */
  cpuInfo: string | null;
  ramGb: number | null;
  diskInfo: string | null;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  printers: string | null;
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
  title?: string | null;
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
  title: string | null;
  /** Baktığı arıza türleri */
  areas: string[];
  isActive: boolean;
  lastLoginAt: string | null;
  mustChangePassword: boolean;
  roles: string[];
}
