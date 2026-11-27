// public/js/api/authApi.js
import { apiClient } from './client.js';

// Đăng nhập hệ thống
export async function login(credentials) {
  const data = await apiClient('/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  });
  // Nếu đăng nhập thành công, lưu token lại
  if (data.token) {
    localStorage.setItem('token', data.token);
  }
  return data;
}

// Đăng ký tài khoản mới
export function register(userData) {
  return apiClient('/auth/register', {
    method: 'POST',
    body: JSON.stringify(userData),
  });
}

// Đăng xuất
export function logout() {
  localStorage.removeItem('token');
  window.location.href = '/login.html';
}