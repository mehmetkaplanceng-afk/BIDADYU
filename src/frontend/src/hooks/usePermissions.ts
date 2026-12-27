import { createContext, useContext } from 'react';
import { permissions } from '../lib/permissions';

/** Oturum yokken hiçbir işlem düğmesi gösterilmez */
export const PermissionsContext = createContext<ReturnType<typeof permissions>>({
  canOperate: false,
  canAdminister: false,
  isSuperAdmin: false,
});

export const usePermissions = () => useContext(PermissionsContext);
