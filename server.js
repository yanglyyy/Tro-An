const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const mysql = require('mysql2/promise');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 8080;

// ---------- MySQL (giữ cho API rooms/auth nếu cần) ----------
const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '123456',
    database: process.env.DB_NAME || 'quan_ly_phong_tro',
    port: Number(process.env.DB_PORT || 3306),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

async function checkDatabaseConnection() {
    try {
        const connection = await pool.getConnection();
        console.log('--------------------------------------------------');
        console.log('Kết nối thành công tới cơ sở dữ liệu MySQL!');
        console.log('--------------------------------------------------');
        connection.release();
    } catch (err) {
        console.error('Lỗi kết nối MySQL (có thể bỏ qua nếu chỉ dùng localStorage/WS):', err.message);
    }
}
checkDatabaseConnection();

app.use(express.json());
const publicPath = path.join(__dirname, 'public');
app.use(express.static(publicPath));

// ---------- REST API cơ bản (phòng + auth) ----------
app.get('/api/rooms', async (req, res) => {
    try {
        const { status, property_id } = req.query;
        let query = 'SELECT * FROM rooms WHERE 1=1';
        let params = [];
        if (status) { query += ' AND status = ?'; params.push(status); }
        if (property_id) { query += ' AND property_id = ?'; params.push(property_id); }
        const [rows] = await pool.query(query, params);
        res.json({ success: true, data: rows });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: 'Lỗi server khi lấy danh sách phòng' });
    }
});

app.post('/api/rooms', async (req, res) => {
    try {
        const { property_id, room_number, price, area, status } = req.body;
        if (!property_id || !room_number || !price) {
            return res.status(400).json({ success: false, message: 'Vui lòng điền đủ thông tin bắt buộc!' });
        }
        const [result] = await pool.query(
            'INSERT INTO rooms (property_id, room_number, price, area, status) VALUES (?, ?, ?, ?, ?)',
            [property_id, room_number, price, area || 0, status || 'available']
        );
        broadcast({ type: 'room_added', id: result.insertId, property_id, room_number, price, area, status: status || 'available' });
        res.status(201).json({ success: true, message: 'Thêm phòng thành công!', roomId: result.insertId });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: 'Lỗi server khi thêm phòng' });
    }
});

app.post('/api/auth/register', async (req, res) => {
    try {
        const { username, full_name, password, email, role } = req.body;
        if (!username || !password) {
            return res.status(400).json({ success: false, message: 'Vui lòng nhập tên đăng nhập và mật khẩu!' });
        }
        const [existingUser] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
        if (existingUser.length > 0) {
            return res.status(400).json({ success: false, message: 'Tên đăng nhập này đã tồn tại!' });
        }
        const userRole = role || 'tenant';
        const [result] = await pool.query(
            'INSERT INTO users (username, password, email, role) VALUES (?, ?, ?, ?)',
            [username, password, email || '', userRole]
        );
        res.status(201).json({ success: true, message: 'Đăng ký tài khoản thành công!', userId: result.insertId });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: 'Lỗi server khi đăng ký' });
    }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            return res.status(400).json({ success: false, message: 'Vui lòng điền đầy đủ tài khoản và mật khẩu!' });
        }
        const [rows] = await pool.query('SELECT * FROM users WHERE username = ? AND password = ?', [username, password]);
        if (rows.length === 0) {
            return res.status(401).json({ success: false, message: 'Sai tên đăng nhập hoặc mật khẩu!' });
        }
        const user = rows[0];
        res.json({
            success: true,
            message: 'Đăng nhập thành công!',
            user: { id: user.id, username: user.username, email: user.email, role: user.role }
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: 'Lỗi server khi đăng nhập' });
    }
});

app.get('/api/auth/me', async (req, res) => {
    try {
        const userId = req.query.id;
        if (!userId) return res.status(401).json({ success: false, message: 'Chưa đăng nhập' });
        const [rows] = await pool.query('SELECT id, username, email, role FROM users WHERE id = ?', [userId]);
        if (rows.length === 0) return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng' });
        res.json({ success: true, user: rows[0] });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: 'Lỗi server' });
    }
});

app.get('/', (req, res) => {
    res.sendFile(path.join(publicPath, 'index.html'));
});

// ============================================================
// Native WebSocket hub (đồng bộ realtime với SPA TrọAn)
// Client protocol: IDENTIFY, SEED_DATA, REGISTER_USER, UPDATE_*, SEND_MESSAGE
// ============================================================
const COLS = ['users', 'rooms', 'chats', 'friends', 'books', 'reviews', 'tickets', 'contracts', 'notifs', 'mrep', 'favs', 'msgs'];
let store = null; // shared in-memory DB across clients
const clients = new Map(); // ws -> { uid: number|null }

function emptyStore() {
    const d = {};
    COLS.forEach(c => { d[c] = []; });
    return d;
}

function ensureStore() {
    if (!store) store = emptyStore();
    return store;
}

function send(ws, obj) {
    if (ws.readyState === 1) {
        try { ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ }
    }
}

function broadcast(obj, except = null) {
    const raw = JSON.stringify(obj);
    for (const [ws] of clients) {
        if (ws !== except && ws.readyState === 1) {
            try { ws.send(raw); } catch (e) { /* ignore */ }
        }
    }
}

function presenceList() {
    const map = new Map();
    for (const [, meta] of clients) {
        if (meta.uid != null) map.set(String(meta.uid), true);
    }
    return [...map.keys()].map(uid => [Number(uid), true]);
}

function broadcastPresence() {
    broadcast({ type: 'PRESENCE_LIST', list: presenceList() });
}

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
    clients.set(ws, { uid: null });
    console.log(`[WS] client connected (total ${clients.size})`);

    // Gửi snapshot hiện có (hoặc null để client SEED)
    const data = store ? store : null;
    send(ws, { type: 'INIT_DATA', data });

    ws.on('message', (buf) => {
        let m;
        try { m = JSON.parse(String(buf)); } catch (e) { return; }
        if (!m || typeof m.type !== 'string') return;

        const meta = clients.get(ws) || { uid: null };

        switch (m.type) {
            case 'IDENTIFY': {
                meta.uid = m.uid != null ? Number(m.uid) : null;
                clients.set(ws, meta);
                broadcastPresence();
                break;
            }
            case 'SEED_DATA': {
                if (m.data && typeof m.data === 'object') {
                    const db = ensureStore();
                    // Merge users by id/email — không ghi đè mất tài khoản
                    if (Array.isArray(m.data.users)) {
                        const byId = new Map(db.users.map(u => [u.id, u]));
                        const byEmail = new Map(db.users.map(u => [String(u.email || '').toLowerCase(), u]));
                        m.data.users.forEach(ru => {
                            if (!ru || ru.id == null) return;
                            const email = String(ru.email || '').toLowerCase();
                            if (byId.has(ru.id)) {
                                const local = byId.get(ru.id);
                                byId.set(ru.id, { ...local, ...ru, pw: ru.pw || local.pw });
                            } else if (email && byEmail.has(email)) {
                                const local = byEmail.get(email);
                                Object.assign(local, { ...ru, id: local.id, pw: local.pw || ru.pw });
                            } else {
                                db.users.push(ru);
                                byId.set(ru.id, ru);
                                if (email) byEmail.set(email, ru);
                            }
                        });
                        // rebuild from map unique by id
                        const seen = new Set();
                        db.users = [];
                        for (const u of byId.values()) {
                            if (!seen.has(u.id)) { seen.add(u.id); db.users.push(u); }
                        }
                    }
                    COLS.filter(c => c !== 'users').forEach(c => {
                        if (!Array.isArray(m.data[c])) return;
                        if (!db[c].length) db[c] = m.data[c];
                        else if (m.data[c].length > db[c].length) {
                            const map = new Map(db[c].filter(x => x && x.id != null).map(x => [x.id, x]));
                            m.data[c].forEach(item => {
                                if (item && item.id != null && !map.has(item.id)) {
                                    db[c].push(item);
                                    map.set(item.id, item);
                                }
                            });
                        }
                    });
                    broadcast({ type: 'USERS_UPDATED', users: db.users }, ws);
                }
                break;
            }
            case 'REGISTER_USER': {
                const db = ensureStore();
                if (m.user && m.user.id != null) {
                    const email = String(m.user.email || '').toLowerCase();
                    const i = db.users.findIndex(u => u.id === m.user.id || (email && String(u.email || '').toLowerCase() === email));
                    if (i >= 0) {
                        db.users[i] = { ...db.users[i], ...m.user, pw: m.user.pw || db.users[i].pw };
                    } else {
                        db.users.push(m.user);
                    }
                    broadcast({ type: 'USERS_UPDATED', users: db.users });
                }
                break;
            }
            case 'UPDATE_USERS': {
                const db = ensureStore();
                if (Array.isArray(m.users)) {
                    // Merge rather than replace
                    const byId = new Map(db.users.map(u => [u.id, u]));
                    m.users.forEach(ru => {
                        if (!ru || ru.id == null) return;
                        if (byId.has(ru.id)) {
                            const local = byId.get(ru.id);
                            byId.set(ru.id, { ...local, ...ru, pw: ru.pw || local.pw });
                        } else {
                            byId.set(ru.id, ru);
                        }
                    });
                    db.users = [...byId.values()];
                    broadcast({ type: 'USERS_UPDATED', users: db.users }, ws);
                }
                break;
            }
            case 'UPDATE_ROOMS': {
                const db = ensureStore();
                if (Array.isArray(m.rooms)) {
                    db.rooms = m.rooms;
                    broadcast({ type: 'INIT_ROOMS', rooms: db.rooms }, ws);
                }
                break;
            }
            case 'UPDATE_FRIENDSHIPS': {
                const db = ensureStore();
                if (Array.isArray(m.friends)) {
                    db.friends = m.friends;
                    broadcast({ type: 'FRIENDSHIPS_UPDATED', friends: db.friends }, ws);
                }
                break;
            }
            case 'SEND_MESSAGE': {
                const db = ensureStore();
                if (m.message) {
                    db.msgs.push(m.message);
                    broadcast({ type: 'MESSAGES_UPDATED', msgs: db.msgs });
                }
                break;
            }
            case 'UPDATE_MESSAGES': {
                const db = ensureStore();
                if (Array.isArray(m.msgs)) {
                    db.msgs = m.msgs;
                    broadcast({ type: 'MESSAGES_UPDATED', msgs: db.msgs }, ws);
                }
                break;
            }
            case 'UPDATE_DATA': {
                const db = ensureStore();
                if (m.name && COLS.includes(m.name) && Array.isArray(m.data)) {
                    db[m.name] = m.data;
                    broadcast({ type: 'DATA_UPDATED', name: m.name, data: db[m.name] }, ws);
                }
                break;
            }
            case 'CHAT_READ': {
                // Broadcast read receipt to other clients
                broadcast({ type: 'CHAT_READ', chat: m.chat, uid: m.uid, ts: m.ts || Date.now() }, ws);
                break;
            }
            default:
                break;
        }
    });

    ws.on('close', () => {
        clients.delete(ws);
        broadcastPresence();
        console.log(`[WS] client disconnected (total ${clients.size})`);
    });

    ws.on('error', (err) => {
        console.error('[WS] error:', err.message);
    });
});

// Railway/Render cần bind 0.0.0.0, không chỉ localhost
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server HTTP + WebSocket đang chạy tại port ${PORT}`);
    console.log(`WebSocket endpoint: /ws`);
});
