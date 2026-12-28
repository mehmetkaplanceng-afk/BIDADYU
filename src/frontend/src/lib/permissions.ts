import type { User } from '../services/types';

export const ROLES = [
  { value: 'SuperAdmin', label: 'Tam yetkili', description: 'Her şeyi yapar. E-posta gönderimi ve robot doğrulaması ayarlarını yalnızca bu yetki değiştirir.' },
  { value: 'SystemAdmin', label: 'Yönetici', description: 'Kullanıcı ekler, bilgisayarları ve programları yönetir.' },
  { value: 'ITOperator', label: 'BT personeli', description: 'Taleplere bakar, bilgisayar onaylar, program yükler ve kurar.' },
  { value: 'Viewer', label: 'İzleyici', description: 'Talepleri, bilgisayarları ve programları görür, değişiklik yapamaz.' },
];

export const roleLabel = (role: string | undefined) => ROLES.find((r) => r.value === role)?.label ?? 'Yetkisiz';

/** Yalnızca düğmeleri gizlemek içindir; asıl denetimi sunucu yapar. */
export const permissions = (user: User) => {
  const has = (...roles: string[]) => user.roles.some((r) => roles.includes(r));
  return {
    canOperate: has('SuperAdmin', 'SystemAdmin', 'ITOperator'),
    canAdminister: has('SuperAdmin', 'SystemAdmin'),
    isSuperAdmin: has('SuperAdmin'),
  };
};
