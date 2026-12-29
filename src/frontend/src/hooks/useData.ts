import { createContext, useContext } from 'react';
import type { Asset, Computer, Deployment, License, Package, Software, StockItem, User } from '../services/types';
import type { Resource } from './useResource';
import type { TicketActions } from './useTickets';

/**
 * Bütün sayfaların paylaştığı kayıtlar. Tek yerden yenilenir; sayfa değiştirince
 * yeniden yüklenmez, arama ve bildirim merkezi de aynı veriyi kullanır.
 */
export interface AppData {
  user: User;
  computers: Resource<Computer[]>;
  /** Dağıtımları görme yetkisi yoksa hep boştur */
  deployments: Resource<Deployment[]>;
  packages: Resource<Package[]>;
  software: Resource<Software[]>;
  assets: Resource<Asset[]>;
  stock: Resource<StockItem[]>;
  licenses: Resource<License[]>;
  tickets: TicketActions;
  onChangeEmail: () => void;
  onChangePassword: () => void;
  onLogout: () => void;
}

export const DataContext = createContext<AppData | null>(null);

export const useData = () => {
  const data = useContext(DataContext);
  if (!data) throw new Error('DataContext dışında useData kullanıldı');
  return data;
};
