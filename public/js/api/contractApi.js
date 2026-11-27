// public/js/api/contractApi.js
import { apiClient } from './client.js';

// Lấy danh sách hợp đồng
export function getContracts() {
  return apiClient('/contracts', { method: 'GET' });
}

// Tạo mới hợp đồng thuê phòng
export function createContract(contractData) {
  return apiClient('/contracts', {
    method: 'POST',
    body: JSON.stringify(contractData),
  });
}

// Thanh lý / kết thúc hợp đồng
export function terminateContract(contractId) {
  return apiClient(`/contracts/${contractId}/terminate`, {
    method: 'PATCH',
  });
}