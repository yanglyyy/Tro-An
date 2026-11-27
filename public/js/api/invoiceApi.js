// public/js/api/invoiceApi.js
import { apiClient } from './client.js';

// Lấy danh sách hóa đơn (có thể lọc theo phòng hoặc trạng thái chưa thanh toán)
export function getInvoices(roomId = '') {
  const endpoint = roomId ? `/invoices?roomId=${roomId}` : '/invoices';
  return apiClient(endpoint, { method: 'GET' });
}

// Tạo hóa đơn tiền điện/nước/phòng mới hàng tháng
export function createInvoice(invoiceData) {
  return apiClient('/invoices', {
    method: 'POST',
    body: JSON.stringify(invoiceData),
  });
}

// Cập nhật trạng thái thanh toán (Đã thanh toán / Chưa thanh toán)
export function updateInvoiceStatus(invoiceId, status) {
  return apiClient(`/invoices/${invoiceId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}