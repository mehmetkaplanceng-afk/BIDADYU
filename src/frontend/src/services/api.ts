import axios, { type InternalAxiosRequestConfig } from 'axios';
import type { User } from './types';

const baseURL = '/api';

export const AUTH_EXPIRED_EVENT = 'bidadyu:auth-expired';
export const USER_CHANGED_EVENT = 'bidadyu:user-changed';

// Bu adreslerde 401, süresi dolmuş oturum anlamına gelmez
const PUBLIC_URLS = ['/Auth/login', '/Auth/refresh', '/Auth/logout', '/Auth/config', '/Auth/forgot-password', '/Auth/reset-password'];

const api = axios.create({ baseURL });

export const saveSession = (data: any) => {
  localStorage.setItem('token', data.accessToken);
  localStorage.setItem('refreshToken', data.refreshToken);
  localStorage.setItem('user', JSON.stringify({ ...data.user, mustChangePassword: data.mustChangePassword }));
};

export const getUser = (): User | null => {
  const user = localStorage.getItem('user');
  return localStorage.getItem('token') && user ? JSON.parse(user) : null;
};

export const updateUser = (changes: Partial<User>) => {
  localStorage.setItem('user', JSON.stringify({ ...getUser(), ...changes }));
};

/** Oturumu sunucuda da kapatır; sunucuya ulaşılamasa bile bu cihazdan siler. */
export const logout = () => {
  const refreshToken = localStorage.getItem('refreshToken');
  clearSession();
  if (refreshToken) void axios.post(`${baseURL}/Auth/logout`, { refreshToken }).catch(() => undefined);
};

export const clearSession = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
};

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Yenileme token'ı tek kullanımlıktır; aynı anda gelen 401'ler tek bir yenilemeyi paylaşır.
let refreshing: Promise<string | null> | null = null;

/** Yeni access token'ı döner; oturum gerçekten bittiyse null. Ağ hatasında hata fırlatır. */
const refreshSession = async (): Promise<string | null> => {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) return null;
  try {
    const { data } = await axios.post(`${baseURL}/Auth/refresh`, { refreshToken });
    saveSession(data);
    window.dispatchEvent(new Event(USER_CHANGED_EVENT));
    return data.accessToken;
  } catch (err) {
    if (!axios.isAxiosError(err) || err.response?.status !== 401) throw err;
    // Başka bir sekme bu arada yenilemiş olabilir
    return localStorage.getItem('refreshToken') !== refreshToken ? localStorage.getItem('token') : null;
  }
};

api.interceptors.response.use(undefined, async (error) => {
  const config = error.config as (InternalAxiosRequestConfig & { retried?: boolean }) | undefined;
  if (error.response?.status !== 401 || !config || config.retried || PUBLIC_URLS.includes(config.url ?? '')) {
    throw error;
  }
  config.retried = true;

  refreshing ??= refreshSession().finally(() => {
    refreshing = null;
  });
  const token = await refreshing;

  if (!token) {
    if (localStorage.getItem('token')) {
      clearSession();
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    throw error;
  }
  return api(config);
});

/** Sunucunun açıklaması varsa onu, yoksa verilen metni döner. */
export const errorText = (err: unknown, fallback: string): string => {
  if (!axios.isAxiosError(err)) return fallback;
  if (!err.response) return 'Sunucuya ulaşılamıyor.';
  if (err.response.status === 403) return (err.response.data?.message ?? 'Bu işlem için yetkiniz yok.');
  return err.response.data?.message ?? fallback;
};

export default api;
