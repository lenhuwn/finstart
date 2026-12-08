/* =====================================================================
   FINSTART – STORE.JS (Phiên bản hoàn chỉnh tích hợp Firebase & Cloud)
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

    /* ========== 1. HẰNG SỐ & PHÂN QUYỀN GÓI ========== */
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

    /* ========== 2. TIỆN ÍCH LƯU TRỮ & ĐỊNH DẠNG ========== */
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
    function remove(key, storage) {
        try { (storage || LOCAL).removeItem(key); } catch (e) { /* bỏ qua */ }
    }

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

    const normName = s => String(s == null ? '' : s).normalize('NFC').trim().replace(/\
