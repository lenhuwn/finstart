/* =====================================================================
   FINSTART – STORE.JS (Phiên bản tích hợp Cloud Firestore & Firebase Auth)
   Đồng bộ 2 chiều giữa localStorage (tốc độ tức thì) và Cloud Firestore
   (lưu trữ vĩnh viễn trên đám mây theo từng tài khoản).
   ===================================================================== */
import { auth, googleProvider, db } from './firebase-config.js';
import {
    signInWithPopup,
    signOut
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js';
import {
    doc,
    getDoc,
    setDoc,
    deleteDoc
} from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';

(function () {
    'use strict';
    const FS = (window.FS = window.FS || {});

    /* ========== 1. HẰNG SỐ ========== */
    FS.CATEGORIES = {
        chi: [
            { id: 'an-uong',   name: 'Ăn uống',     emoji: '🍜', group: 'thiet-yeu' },
            { id: 'nha-tro',   name: 'Nhà trọ',     emoji: '🏠', group: 'thiet-yeu' },
            { id: 'hoc-tap',   name: 'Học tập',     emoji: '📚', group: 'thiet-yeu' },
            { id: 'di-lai',    name: 'Đi lại',      emoji: '🛵', group: 'thiet-yeu' },
            { id: 'cafe',      name: 'Cafe',        emoji: '☕', group: 'ca-nhan' },
            { id: 'mua-sam',   name: 'Mua sắm',     emoji: '🛍️', group: 'ca-nhan' },
            { id: 'giai-tri',  name: 'Giải trí',    emoji: '🎮', group: 'ca-nhan' },
            { id: 'chi-khac',  name: 'Chi khác',    emoji: '📦', group: 'ca-nhan' }
        ],
        thu: [
            { id: 'tro-cap',   name: 'Trợ cấp gia đình', emoji: '🏡' },
            { id: 'luong',     name: 'Lương part-time',  emoji: '💼' },
            { id: 'hoc-bong',  name: 'Học bổng',         emoji: '🎓' },
            { id: 'thu-khac',  name: 'Thu khác',         emoji: '💰' }
        ]
    };
    FS.ACCOUNT_TYPES = ['Tiền mặt', 'Tài khoản ngân hàng', 'Ví điện tử', 'Sổ tiết kiệm'];
    FS.ACCOUNT_STATUS = ['Đang hoạt động', 'Đang tích lũy', 'Tạm khóa'];

    FS.PLANS = {
        free:   { id: 'free',   name: 'Sinh viên Khởi đầu', short: 'Khởi đầu',   price: 0 },
        pro:    { id: 'pro',    name: 'FinStart PRO',       short: 'PRO',        price: 23200 },
        expert: { id: 'expert', name: 'Gói Chuyên sâu',     short: 'Chuyên sâu', price: 79200 }
    };
    FS.PLAN_LABELS = {
        free: 'Sinh viên Khởi đầu (Free)',
        pro: 'FinStart PRO',
        expert: 'Gói Chuyên sâu (Mentor AI)'
    };
    FS.plan = id => FS.PLANS[id] || FS.PLANS.free;
    FS.currentPlan = function () {
        const me = FS.auth && FS.auth.current ? FS.auth.current() : null;
        return (me && me.plan) || 'free';
    };
    FS.isPro = function () {
        const p = FS.currentPlan();
        return p === 'pro' || p === 'expert';
    };
    FS.isExpert = function () {
        return FS.currentPlan() === 'expert';
    };

    FS.NEW_CASH = '__new_cash__';
    FS.MAX_AMOUNT = 10e9;

    FS.category = function (id) {
        if (id === 'chuyen-khoan') return { id, name: 'Chuyển khoản', emoji: '🔁' };
        return FS.CATEGORIES.chi.concat(FS.CATEGORIES.thu).find(c => c.id === id) || { id, name: 'Khác', emoji: '📦' };
    };

    /* ========== 2. TIỆN ÍCH ========== */
    const KEY_USERS = 'fs_users';
    const KEY_SESSION = 'fs_session';
    const DATA_PREFIX = 'fs_data_';
    const dataKey = uid => DATA_PREFIX + uid;
    const GUEST_ID = 'guest';
    FS.KEYS = { users: KEY_USERS, session: KEY_SESSION, dataPrefix: DATA_PREFIX };

    const tabMemory = (function () {
        let obj = {};
        try { if (window.name && window.name.indexOf('FS:') === 0) obj = JSON.parse(window.name.slice(3)); } catch (e) { obj = {}; }
        const flush = () => { try { window.name = 'FS:' + JSON.stringify(obj); } catch (e) { /* bỏ qua */ } };
        return {
            getItem: k => (Object.prototype.hasOwnProperty.call(obj, k) ? obj[k] : null),
            setItem: (k, v) => { obj[k] = String(v); flush(); },
            removeItem: k => { delete obj[k]; flush(); }
        };
    })();
    function usable(getStorage) {
        try {
            const st = getStorage();
            st.setItem('__fs_test', '1');
            st.removeItem('__fs_test');
            return st;
        } catch (e) { return null; }
    }
    const LOCAL = usable(() => window.localStorage) || usable(() => window.sessionStorage) || tabMemory;
    const SESSION = usable(() => window.sessionStorage) || tabMemory;
    FS.storageMode = LOCAL === tabMemory ? 'tab' : 'browser';

    function readRaw(key, storage) {
        try { return (storage || LOCAL).getItem(key); } catch (e) { return null; }
    }
    function read(key, fallback, storage) {
        try {
            const raw = readRaw(key, storage);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) { return fallback; }
    }
    function write(key, value, storage) {
        try { (storage || LOCAL).setItem(key, JSON.stringify(value)); return true; }
        catch (e) { return false; }
    }
    function remove(key, storage) { try { (storage || LOCAL).removeItem(key); } catch (e) { /* bỏ qua */ } }

    FS.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

    async function hashPassword(password, salt) {
        const text = salt + ':' + password;
        try {
            if (window.crypto && crypto.subtle) {
                const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
                return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
            }
        } catch (e) { /* dùng cách dự phòng */ }
        let h = 5381;
        for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
        return 'x' + h.toString(16);
    }

    const normName = s => String(s == null ? '' : s).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

    function addMonths(date, n) {
        const d = new Date(date);
        const day = d.getDate();
        d.setMonth(d.getMonth() + n);
        if (d.getDate() < day) d.setDate(0);
        return d;
    }

    // Đọc gói đã chọn từ sessionStorage hoặc tham số ?plan= trên URL
    function consumePendingPlan() {
        let found = null;
        try {
            const p = window.sessionStorage.getItem('fs_pending_plan');
            if (p && ['free', 'pro', 'expert'].includes(p)) {
                window.sessionStorage.removeItem('fs_pending_plan');
                found = p;
            }
        } catch (e) { /* bỏ qua */ }
        if (!found) {
            try {
                const qp = new URLSearchParams(window.location.search).get('plan');
                if (qp && ['free', 'pro', 'expert'].includes(qp)) found = qp;
            } catch (e) { /* bỏ qua */ }
        }
        return found;
    }

    FS.fmt = {
        money(n) { return Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' đ'; },
        signed(n, type) {
            const s = FS.fmt.money(Math.abs(n));
            if (!Math.round(Number(n) || 0)) return s;
            if (type === 'thu') return '+' + s;
            if (type === 'chi') return '-' + s;
            return s;
        },
        short(n) {
            n = Number(n) || 0;
            const a = Math.abs(n);
            const one = v => String(Math.round(v * 10) / 10).replace('.', ',');
            if (a >= 999950000) return one(n / 1e9) + ' tỷ';
            if (a >= 999500) return one(n / 1e6) + ' tr';
            if (a >= 1000) return Math.round(n / 1e3) + 'k';
            return String(Math.round(n));
        },
        date(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; },
        day(stamp) { const d = new Date(stamp); return stamp && !isNaN(d) ? FS.fmt.date(FS.fmt.iso(d)) : ''; },
        dateTime(stamp) {
            const d = new Date(stamp);
            if (!stamp || isNaN(d)) return '';
            return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + FS.fmt.day(d);
        },
        month(ym) { const [y, m] = ym.split('-'); return `Tháng ${m}/${y}`; },
        today() { return FS.fmt.iso(new Date()); },
        iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); },
        now() { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); },
        parseMoney(str) {
            if (typeof str === 'number') return isFinite(str) ? Math.round(str) : NaN;
            let s = String(str || '').trim().toLowerCase()
                .replace(/\s|vnđ|vnd|đ|₫/g, '')
                .replace(/triệu|trieu/g, 'tr')
                .replace(/nghìn|nghin|ngàn|ngan/g, 'k');
            if (!s) return NaN;
            const short = s.match(/^(\d+)(tr|m|k)(\d{1,3})$/);
            if (short) return Math.round(parseFloat(short[1] + '.' + short[3]) * (short[2] === 'k' ? 1e3 : 1e6));
            let mul = 1;
            if (/(tr|m)$/.test(s)) { mul = 1e6; s = s.replace(/(tr\vert{}m)$/, ''); }
            else if (/k$/.test(s)) { mul = 1e3; s = s.slice(0, -1); }
            if (mul > 1) s = s.replace(',', '.');
            else s = s.replace(/[.,]/g, '');
            if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
            return Math.round(parseFloat(s) * mul);
        }
    };

    FS.amountError = function (n) {
        if (typeof n !== 'number' || isNaN(n) || n <= 0) return 'Vui lòng nhập số tiền hợp lệ lớn hơn 0 (ví dụ: 50.000, 50k, 1,5tr).';
        if (n > FS.MAX_AMOUNT) return 'Số tiền quá lớn (tối đa 10 tỷ đồng mỗi giao dịch).';
        return '';
    };

    FS.escape = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    /* ========== KẾT NỐI ĐỒNG BỘ CLOUD FIRESTORE (CÓ TIMEOUT CHỐNG LAG) ========== */
    const cloudDocId = email => String(email || '').trim().toLowerCase().replace(/[^a-z0-9@._-]/g, '_');

    function withTimeout(promise, ms) {
        return Promise.race([
            promise,
            new Promise((_, reject) => setTimeout(() => reject(new Error('Cloud timeout')), ms))
        ]);
    }

    let pushTimer = null;
    function scheduleCloudPush(userObj, financialData) {
        if (!userObj || userObj.guest || userObj.id === 'demo') return;
        clearTimeout(pushTimer);
        pushTimer = setTimeout(() => { pushUserToCloud(userObj, financialData); }, 400);
    }

    async function pushUserToCloud(userObj, financialData) {
        if (!userObj || userObj.guest || userObj.id === 'demo') return;
        const docId = cloudDocId(userObj.email);
        if (!docId) return;
        try {
            const payload = {
                profile: userObj,
                updatedAt: new Date().toISOString()
            };
            if (financialData) payload.data = financialData;
            await withTimeout(setDoc(doc(db, 'finstart_users', docId), payload, { merge: true }), 4000);
        } catch (err) {
            console.warn('[FinStart Cloud] Bỏ qua đồng bộ lên Firestore:', err.message || err);
        }
    }

    async function pullUserFromCloud(email) {
        const docId = cloudDocId(email);
        if (!docId) return null;
        try {
            const snap = await withTimeout(getDoc(doc(db, 'finstart_users', docId)), 3000);
            return snap.exists() ? snap.data() : null;
        } catch (err) {
            console.warn('[FinStart Cloud] Bỏ qua tải từ Firestore:', err.message || err);
            return null;
        }
    }

    /* ========== 3. ĐĂNG KÝ / ĐĂNG NHẬP / HỒ SƠ ========== */
    FS.auth = {
        users() { return read(KEY_USERS, []); },

        _patch(id, changes, immediateCloud) {
            const users = this.users();
            const u = users.find(x => x.id === id);
            if (!u) return null;
            Object.assign(u, changes);
            write(KEY_USERS, users);
            if (immediateCloud) pushUserToCloud(u, null);
            else scheduleCloudPush(u, null);
            return u;
        },

        async register({ name, email, password, school, sampleData }) {
            email = String(email).trim().toLowerCase();
            if (this.users().some(u => u.email === email)) throw new Error('Email này đã được đăng ký. Hãy đăng nhập.');

            const cloudRecord = await pullUserFromCloud(email);
            if (cloudRecord && cloudRecord.profile) {
                throw new Error('Email này đã được đăng ký trên hệ thống. Hãy chuyển sang tab Đăng nhập.');
            }

            const salt = FS.uid();
            const pendingPlan = consumePendingPlan();
            const now = new Date();
            const hasPaidPlan = pendingPlan && pendingPlan !== 'free' && FS.PLANS[pendingPlan];
            const user = {
                id: FS.uid(),
                name: String(name).trim(),
                email,
                school: String(school || '').trim(),
                salt,
                passHash: await hashPassword(password, salt),
                plan: hasPaidPlan ? pendingPlan : 'free',
                planStartedAt: hasPaidPlan ? now.toISOString() : null,
                planExpiresAt: hasPaidPlan ? addMonths(now, 1).toISOString() : null,
                planUpdatedAt: now.toISOString(),
                payments: [],
                createdAt: now.toISOString()
            };
            const initialData = sampleData ? buildSampleData() : emptyData();
            write(KEY_USERS, this.users().concat(user));
            write(dataKey(user.id), initialData);
            this._startSession(user.id, true);

            pushUserToCloud(user, initialData);
            return user;
        },

        async login(email, password, remember) {
            email = String(email).trim().toLowerCase();
            let user = this.users().find(u => u.email === email);
            const pendingPlan = consumePendingPlan();

            const cloudRecord
