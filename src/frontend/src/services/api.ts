import axios, { type InternalAxiosRequestConfig } from 'axios';

const baseURL = import.meta.env.VITE_API_URL || '/api';

export const AUTH_EXPIRED_EVENT = 'bidadyu:auth-expired';

const api = axios.create({ baseURL });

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
    localStorage.setItem('token', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    return data.accessToken;
  } catch (err) {
    if (!axios.isAxiosError(err) || err.response?.status !== 401) throw err;
    // Başka bir sekme bu arada yenilemiş olabilir
    return localStorage.getItem('refreshToken') !== refreshToken ? localStorage.getItem('token') : null;
  }
};

api.interceptors.response.use(undefined, async (error) => {
  const config = error.config as (InternalAxiosRequestConfig & { retried?: boolean }) | undefined;
  if (error.response?.status !== 401 || !config || config.retried || config.url?.startsWith('/Auth/')) {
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

export const getComputers = () => api.get('/Computers');
export const getSoftware = () => api.get('/Software');
export const getDeployments = () => api.get('/Deployments');
export const approveAgent = (id: string) => api.post(`/Computers/approve-agent/${id}`);

export default api;
