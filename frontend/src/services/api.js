import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('flysmart_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const currentPath = window.location.pathname;
      localStorage.removeItem('flysmart_token');
      localStorage.removeItem('flysmart_user');
      if (!['/login', '/admin/login', '/register', '/forgot-password', '/reset-password'].includes(currentPath)) {
        window.dispatchEvent(new CustomEvent('flysmart:unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  verifyLoginOtp: (payload) => api.post('/auth/verify-otp', payload).then((r) => r.data),
  adminLogin: (payload) => api.post('/auth/admin/login', payload).then((r) => r.data),
  adminVerifyOtp: (payload) => api.post('/auth/admin/verify-otp', payload).then((r) => r.data),
  updateAdminSecurity: (payload) => api.put('/auth/admin/security', payload).then((r) => r.data),
  getGoogleConfig: () => api.get('/auth/google-config').then((r) => r.data),
  googleLogin: (credential) => api.post('/auth/google', { credential }).then((r) => r.data),
  logout: () => api.post('/auth/logout').then((r) => r.data),
  forgotPassword: (payload) => api.post('/auth/forgot-password', payload).then((r) => r.data),
  resetPassword: (payload) => api.post('/auth/reset-password', payload).then((r) => r.data),
  getProfile: () => api.get('/auth/me').then((r) => r.data),
  updateProfile: (payload) => api.put('/auth/profile', payload).then((r) => r.data),
};

export const alertsApi = {
  create: (payload) => api.post('/alerts', payload).then((r) => r.data),
  list: () => api.get('/alerts').then((r) => r.data),
  getById: (id) => api.get(`/alerts/${encodeURIComponent(id)}`).then((r) => r.data),
  update: (id, payload) => api.put(`/alerts/${encodeURIComponent(id)}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/alerts/${encodeURIComponent(id)}`).then((r) => r.data),
  getHistory: (id) => api.get(`/alerts/${encodeURIComponent(id)}/history`).then((r) => r.data),
  checkNow: (id) => api.post(`/alerts/${encodeURIComponent(id)}/check`).then((r) => r.data),
};

export const notificationsApi = {
  list: () => api.get('/notifications').then((r) => r.data),
  markRead: (id) => api.put(`/notifications/${encodeURIComponent(id)}/read`).then((r) => r.data),
  markAllRead: () => api.put('/notifications/read-all').then((r) => r.data),
};

export const adminApi = {
  getDashboard: () => api.get('/admin/dashboard').then((r) => r.data),
  getUsers: () => api.get('/admin/users').then((r) => r.data),
  updateUser: (id, payload) => api.put(`/admin/users/${encodeURIComponent(id)}`, payload).then((r) => r.data),
  getAlerts: () => api.get('/admin/alerts').then((r) => r.data),
  getNotifications: () => api.get('/admin/notifications').then((r) => r.data),
  getErrors: () => api.get('/admin/errors').then((r) => r.data),
  getAuthLogs: () => api.get('/admin/auth-logs').then((r) => r.data),
  getActivity: (userId) =>
    api.get('/admin/activity', { params: userId ? { user_id: userId } : {} }).then((r) => r.data),
};

export default api;
