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
      if (!['/login', '/register', '/forgot-password', '/reset-password'].includes(currentPath)) {
        window.dispatchEvent(new CustomEvent('flysmart:unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  forgotPassword: (payload) => api.post('/auth/forgot-password', payload).then((r) => r.data),
  resetPassword: (payload) => api.post('/auth/reset-password', payload).then((r) => r.data),
  getProfile: () => api.get('/auth/me').then((r) => r.data),
  updateProfile: (payload) => api.put('/auth/profile', payload).then((r) => r.data),
};

export const flightsApi = {
  search: (payload) => api.post('/flights/search', payload).then((r) => r.data),
  getDetails: (offerId) => api.get(`/flights/details/${encodeURIComponent(offerId)}`).then((r) => r.data),
  revalidate: (payload) => api.post('/flights/revalidate', payload).then((r) => r.data),
};

export const bookingsApi = {
  create: (payload) => api.post('/bookings/create', payload).then((r) => r.data),
  list: () => api.get('/bookings').then((r) => r.data),
  getById: (id) => api.get(`/bookings/${encodeURIComponent(id)}`).then((r) => r.data),
  cancel: (payload) => api.post('/bookings/cancel', payload).then((r) => r.data),
};

export const paymentsApi = {
  createOrder: (payload) => api.post('/payments/create-order', payload).then((r) => r.data),
  verify: (payload) => api.post('/payments/verify', payload).then((r) => r.data),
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
  getBookings: () => api.get('/admin/bookings').then((r) => r.data),
  getAlerts: () => api.get('/admin/alerts').then((r) => r.data),
  getNotifications: () => api.get('/admin/notifications').then((r) => r.data),
  getErrors: () => api.get('/admin/errors').then((r) => r.data),
};

export default api;
