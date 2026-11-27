// public/js/api/roomApi.js
import { apiClient } from './client.js';

// 1. Lấy danh sách phòng trọ (có thể kèm bộ lọc giá, diện tích, trạng thái trống/đã thuê)
export function getRooms(filters = {}) {
  const queryParams = new URLSearchParams(filters).toString();
  const endpoint = queryParams ? `/rooms?${queryParams}` : '/rooms';
  return apiClient(endpoint, { method: 'GET' });
}

// 2. Lấy chi tiết thông tin 1 phòng trọ theo ID
export function getRoomById(roomId) {
  return apiClient(`/rooms/${roomId}`, { method: 'GET' });
}

// 3. Thêm phòng trọ mới (Dành cho Chủ trọ/Admin)
export function createRoom(roomData) {
  return apiClient('/rooms', {
    method: 'POST',
    body: JSON.stringify(roomData),
  });
}

// 4. Cập nhật thông tin phòng trọ
export function updateRoom(roomId, roomData) {
  return apiClient(`/rooms/${roomId}`, {
    method: 'PUT',
    body: JSON.stringify(roomData),
  });
}

// 5. Xóa phòng trọ
export function deleteRoom(roomId) {
  return apiClient(`/rooms/${roomId}`, { method: 'DELETE' });
}