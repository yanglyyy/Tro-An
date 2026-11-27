import { getRooms, createRoom } from './api/roomApi.js';
import { login, register } from './api/authApi.js';

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Luôn tải danh sách phòng từ MySQL lên
    loadRooms();

    // 2. Kiểm tra phiên đăng nhập thông minh qua Backend
    const savedUser = localStorage.getItem('currentUser');
    
    if (savedUser) {
        try {
            const localUser = JSON.parse(savedUser);
            
            // Gọi API kiểm tra xem user này có thực sự tồn tại trong MySQL không
            const response = await fetch(`/api/auth/me?id=${localUser.id}`);
            const result = await response.json();

            if (result.success) {
                // Nếu chuẩn xác trong MySQL, giữ nguyên trạng thái đăng nhập
                console.log('Xác thực thành công từ MySQL cho:', result.user.username);
                showLoggedInState(result.user);
            } else {
                // Nếu tài khoản đã bị xóa hoặc lỗi, mới tiến hành đăng xuất giả lập
                localStorage.removeItem('currentUser');
                showLoggedOutState();
            }
        } catch (error) {
            console.error('Lỗi kết nối xác thực:', error);
        }
    } else {
        showLoggedOutState();
    }

    initForms();
});

function showLoggedInState(user) {
    const welcomeDiv = document.getElementById('user-welcome');
    if (welcomeDiv) {
        welcomeDiv.innerHTML = `
            <span>Xin chào, <strong>${user.username}</strong> (${user.role})</span>
            <button id="btnLogout" style="margin-left: 10px; cursor: pointer;">Đăng xuất</button>
        `;
        
        document.getElementById('btnLogout').addEventListener('click', () => {
            localStorage.removeItem('currentUser');
            alert('Đã đăng xuất!');
            location.reload();
        });
    }
}

function showLoggedOutState() {
    const welcomeDiv = document.getElementById('user-welcome');
    if (welcomeDiv) {
        welcomeDiv.innerHTML = `<span>Bạn chưa đăng nhập.</span>`;
    }
}

// Giữ nguyên các hàm loadRooms và initForms như cũ...
async function loadRooms() {
    const roomContainer = document.getElementById('room-list');
    if (!roomContainer) return;

    try {
        const response = await getRooms();
        if (response.success && response.data.length > 0) {
            let html = '';
            response.data.forEach(room => {
                html += `
                    <div class="room-card" style="border: 1px solid #ccc; padding: 10px; margin-bottom: 10px; border-radius: 5px;">
                        <h3>Phòng số: ${room.room_number}</h3>
                        <p>Giá thuê: ${Number(room.price).toLocaleString()} VNĐ/tháng</p>
                        <p>Diện tích: ${room.area} m²</p>
                        <p>Trạng thái: <strong>${room.status === 'available' ? 'Phòng trống' : 'Đã thuê'}</strong></p>
                    </div>
                `;
            });
            roomContainer.innerHTML = html;
        } else {
            roomContainer.innerHTML = '<p>Chưa có phòng trọ nào.</p>';
        }
    } catch (error) {
        roomContainer.innerHTML = '<p style="color: red;">Không thể tải dữ liệu.</p>';
    }
}

function initForms() {
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('login-username').value;
            const password = document.getElementById('login-password').value;

            try {
                const response = await login({ username, password });
                if (response.success) {
                    // Lưu ID và thông tin vào localStorage
                    localStorage.setItem('currentUser', JSON.stringify(response.user));
                    alert('Đăng nhập thành công!');
                    location.reload();
                }
            } catch (error) {
                alert('Đăng nhập thất bại: ' + error.message);
            }
        });
    }

    const addRoomForm = document.getElementById('add-room-form');
    if (addRoomForm) {
        addRoomForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const roomData = {
                property_id: document.getElementById('property_id').value,
                room_number: document.getElementById('room_number').value,
                price: document.getElementById('price').value,
                area: document.getElementById('area').value,
                status: document.getElementById('status').value
            };

            try {
                const result = await createRoom(roomData);
                if (result.success) {
                    alert('Thêm phòng thành công!');
                    addRoomForm.reset();
                    loadRooms(); // Cập nhật lại dữ liệu mới nhất từ MySQL ngay lập tức
                }
            } catch (error) {
                alert('Lỗi: ' + error.message);
            }
        });
    }
}