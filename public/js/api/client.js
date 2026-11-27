// public/js/api/client.js
import { API_BASE_URL, DEFAULT_HEADERS } from './config.js';

export async function apiClient(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  
  // Lấy token đăng nhập từ localStorage (nếu có phân quyền Chủ trọ / Người thuê)
  const token = localStorage.getItem('token');
  const headers = {
    ...DEFAULT_HEADERS,
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const config = {
    ...options,
  headers,
  };

  try {
    const response = await fetch(url, config);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.message || `Lỗi HTTP: ${response.status}`);
    }

    // Trả về dữ liệu JSON từ server
    return await response.json();
  } catch (error) {
    console.error(`[API Error] ${options.method || 'GET'} ${endpoint}:`, error.message);
    throw error;
  }
}