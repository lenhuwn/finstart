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

    function consumePendingPlan() {
        try {
            const p = window.sessionStorage.getItem('fs_pending_plan');
            if (p && ['free', 'pro', 'expert'].includes(p)) {
                window.sessionStorage.removeItem('fs_pending_plan');
                return p;
            }
        } catch (e) { /* bỏ qua */ }
        return null;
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
            if (/(tr|m)$/.test(s)) { mul = 1e6; s = s.replace(/(tr|m)$/, ''); }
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

        _patch(id, changes) {
            const users = this.users();
            const u = users.find(x => x.id === id);
            if (!u) return null;
            Object.assign(u, changes);
            write(KEY_USERS, users);
            scheduleCloudPush(u, null);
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

            const cloudRecord = await pullUserFromCloud(email);
            if (cloudRecord && cloudRecord.profile) {
                const cloudUser = cloudRecord.profile;
                if ((await hashPassword(password, cloudUser.salt)) !== cloudUser.passHash) {
                    throw new Error('Mật khẩu không đúng.');
                }
                if (pendingPlan && pendingPlan !== 'free' && FS.PLANS[pendingPlan]) {
                    const now = new Date();
                    cloudUser.plan = pendingPlan;
                    cloudUser.planStartedAt = now.toISOString();
                    cloudUser.planExpiresAt = addMonths(now, 1).toISOString();
                }
                const others = this.users().filter(u => u.email !== email);
                write(KEY_USERS, others.concat(cloudUser));
                if (cloudRecord.data) {
                    write(dataKey(cloudUser.id), normalize(cloudRecord.data));
                }
                this._startSession(cloudUser.id, remember);
                return cloudUser;
            }

            if (!user) throw new Error('Không tìm thấy tài khoản với email này.');
            if ((await hashPassword(password, user.salt)) !== user.passHash) throw new Error('Mật khẩu không đúng.');
            this._startSession(user.id, remember);
            if (pendingPlan && pendingPlan !== 'free' && FS.PLANS[pendingPlan]) {
                const now = new Date();
                user = this._patch(user.id, {
                    plan: pendingPlan,
                    planStartedAt: now.toISOString(),
                    planExpiresAt: addMonths(now, 1).toISOString()
                }) || user;
            }
            pushUserToCloud(user, read(dataKey(user.id), emptyData()));
            return user;
        },

        async loginWithGoogle() {
            const result = await signInWithPopup(auth, googleProvider);
            const gUser = result.user;
            const email = String(gUser.email).trim().toLowerCase();
            const pendingPlan = consumePendingPlan();

            const cloudRecord = await pullUserFromCloud(email);
            let user;
            if (cloudRecord && cloudRecord.profile) {
                user = cloudRecord.profile;
                if (cloudRecord.data) {
                    write(dataKey(user.id), normalize(cloudRecord.data));
                }
            } else {
                user = this.users().find(u => u.email === email) || {
                    id: gUser.uid,
                    name: gUser.displayName || email.split('@')[0],
                    email,
                    school: '',
                    provider: 'google',
                    plan: 'free',
                    payments: [],
                    createdAt: new Date().toISOString()
                };
                const initData = read(dataKey(user.id), emptyData());
                write(dataKey(user.id), initData);
                pushUserToCloud(user, initData);
            }

            if (pendingPlan && pendingPlan !== 'free' && FS.PLANS[pendingPlan]) {
                const now = new Date();
                user.plan = pendingPlan;
                user.planStartedAt = now.toISOString();
                user.planExpiresAt = addMonths(now, 1).toISOString();
            }

            const others = this.users().filter(u => u.email !== email);
            write(KEY_USERS, others.concat(user));
            this._startSession(user.id, true);
            return user;
        },

        _startSession(userId, remember) {
            const s = { userId, at: Date.now() };
            this.logout();
            write(KEY_SESSION, s, remember ? LOCAL : SESSION);
        },

        startGuest() {
            this.logout();
            consumePendingPlan();
            write(dataKey(GUEST_ID), buildSampleData(), SESSION);
            write(KEY_SESSION, { userId: GUEST_ID, guest: true, name: 'Khách', school: 'Chế độ dùng thử', at: Date.now() }, SESSION);
        },
        isGuest() { const me = this.current(); return !!(me && me.guest); },

        logout() {
            const s = read(KEY_SESSION, null, SESSION);
            if (s && s.guest) remove(dataKey(GUEST_ID), SESSION);
            remove(KEY_SESSION, LOCAL); remove(KEY_SESSION, SESSION);
            try { signOut(auth); } catch (e) { /* bỏ qua */ }
        },

        current() {
            const s = read(KEY_SESSION, null, SESSION) || read(KEY_SESSION, null, LOCAL);
            if (!s) return null;
            if (s.guest) {
                return { id: GUEST_ID, guest: true, name: s.name || 'Khách', school: s.school || 'Chế độ dùng thử',
                         email: 'khach@finstart.vn', plan: 'free', payments: [], createdAt: new Date(s.at || Date.now()).toISOString() };
            }
            return this.users().find(u => u.id === s.userId) || null;
        },

        updateProfile(changes) {
            const me = this.current(); if (!me) return null;
            const clean = {};
            if (changes.name != null) clean.name = String(changes.name).trim().slice(0, 60);
            if (changes.school != null) clean.school = String(changes.school).trim().slice(0, 60);
            if (me.guest) {
                const s = read(KEY_SESSION, null, SESSION) || {};
                write(KEY_SESSION, Object.assign(s, clean), SESSION);
            } else {
                this._patch(me.id, clean);
            }
            return this.current();
        },

        async changePassword(oldPass, newPass) {
            const me = this.current();
            if (!me) throw new Error('Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.');
            if (me.guest) throw new Error('Chế độ khách không có mật khẩu. Hãy tạo tài khoản để dùng tính năng này.');
            if (me.provider === 'google') throw new Error('Tài khoản đăng nhập bằng Google không dùng mật khẩu riêng tại FinStart.');
            if ((await hashPassword(oldPass, me.salt)) !== me.passHash) throw new Error('Mật khẩu hiện tại không đúng.');
            if (newPass === oldPass) throw new Error('Mật khẩu mới phải khác mật khẩu hiện tại.');
            const salt = FS.uid();
            this._patch(me.id, { salt, passHash: await hashPassword(newPass, salt), passChangedAt: new Date().toISOString() });
        },

        async resetPassword(email, name, newPass) {
            email = String(email).trim().toLowerCase();
            const cloudRecord = await pullUserFromCloud(email);
            const u = (cloudRecord && cloudRecord.profile) || this.users().find(x => x.email === email);
            if (!u || normName(u.name) !== normName(name)) {
                throw new Error('Email hoặc họ tên không khớp với tài khoản nào.');
            }
            if ((await hashPassword(newPass, u.salt)) === u.passHash) {
                throw new Error('Mật khẩu mới không được trùng với mật khẩu cũ.');
            }
            const salt = FS.uid();
            const updated = Object.assign({}, u, { salt, passHash: await hashPassword(newPass, salt), passChangedAt: new Date().toISOString() });
            const others = this.users().filter(x => x.email !== email);
            write(KEY_USERS, others.concat(updated));
            await pushUserToCloud(updated, null);
        },

        async deleteAccount() {
            const me = this.current(); if (!me) return;
            if (me.guest) { this.logout(); return; }
            try {
                await deleteDoc(doc(db, 'finstart_users', cloudDocId(me.email)));
            } catch (e) { /* bỏ qua */ }
            write(KEY_USERS, this.users().filter(u => u.id !== me.id));
            remove(dataKey(me.id));
            this.logout();
        },

        /* ========== 4. GÓI DỊCH VỤ & THANH TOÁN ========== */
        purchasePlan(planId, payment) {
            const me = this.current();
            if (!me) throw new Error('Vui lòng đăng nhập để mua gói.');
            if (me.guest) throw new Error('Chế độ khách không thể mua gói. Hãy tạo tài khoản để thanh toán.');
            const plan = FS.PLANS[planId];
            if (!plan || !plan.price) throw new Error('Gói không hợp lệ.');
            if (!payment || payment.status !== 'success') throw new Error('Thanh toán chưa hoàn tất – gói chưa được kích hoạt.');
            const now = new Date();
            const renew = me.plan === plan.id && me.planExpiresAt && new Date(me.planExpiresAt) > now;
            const record = {
                id: 'FS' + now.getTime().toString(36).toUpperCase(),
                plan: plan.id,
                amount: plan.price,
                method: String(payment.method || ''),
                detail: String(payment.detail || ''),
                status: 'success',
                renew: !!renew,
                paidAt: now.toISOString()
            };
            this._patch(me.id, {
                plan: plan.id,
                planStartedAt: renew ? me.planStartedAt : now.toISOString(),
                planExpiresAt: addMonths(renew ? new Date(me.planExpiresAt) : now, 1).toISOString(),
                payments: (me.payments || []).concat(record)
            });
            document.dispatchEvent(new CustomEvent('fs:change'));
            return record;
        },

        cancelPlan() {
            const me = this.current();
            if (!me || me.guest) return;
            this._patch(me.id, { plan: 'free', planStartedAt: null, planExpiresAt: null });
            document.dispatchEvent(new CustomEvent('fs:change'));
        },

        syncPlan() {
            const me = this.current();
            if (!me || me.guest || !me.plan || me.plan === 'free') return null;
            const exp = me.planExpiresAt ? new Date(me.planExpiresAt) : null;
            if (exp && !isNaN(exp) && exp > new Date()) return null;
            this._patch(me.id, { plan: 'free', planStartedAt: null, planExpiresAt: null });
            return { reason: exp ? 'expired' : 'unpaid', plan: me.plan };
        }
    };

    /* ========== 5. DỮ LIỆU NGƯỜI DÙNG ========== */
    function defaultSettings() { return { monthlyBudget: 0, savingGoal: 0, savingGoalName: '' }; }
    function emptyData() { return { accounts: [], transactions: [], settings: defaultSettings() }; }

    function normalize(d) {
        d = d && typeof d === 'object' ? d : emptyData();
        if (!Array.isArray(d.accounts)) d.accounts = [];
        if (!Array.isArray(d.transactions)) d.transactions = [];
        d.settings = Object.assign(defaultSettings(), d.settings && typeof d.settings === 'object' ? d.settings : {});
        return d;
    }
    const newestFirst = (a, b) => ((b.date || '') + (b.time || '')).localeCompare((a.date || '') + (a.time || ''));

    function storeOf(me) { return me.guest ? SESSION : LOCAL; }

    let cache = { key: null, raw: undefined, data: null, sorted: null };
    function snapshot() {
        const me = FS.auth.current();
        if (!me) return { data: emptyData(), sorted: [] };
        const key = dataKey(me.id);
        const raw = readRaw(key, storeOf(me));
        if (cache.key !== key || cache.raw !== raw) {
            let parsed = null;
            try { parsed = raw ? JSON.parse(raw) : null; } catch (e) { parsed = null; }
            const data = normalize(parsed);
            cache = { key, raw, data, sorted: data.transactions.slice().sort(newestFirst) };
        }
        return cache;
    }

    function resolveAccount(d, accountId) {
        if (accountId !== FS.NEW_CASH) return accountId;
        let acc = d.accounts.find(a => a.type === 'Tiền mặt' && a.status !== 'Tạm khóa');
        if (!acc) {
            acc = { id: FS.uid(), name: 'Ví tiền mặt', type: 'Tiền mặt', initial: 0, status: 'Đang hoạt động', inReport: true, note: '' };
            d.accounts.push(acc);
        }
        return acc.id;
    }

    FS.db = {
        load() {
            const me = FS.auth.current();
            if (!me) return emptyData();
            return normalize(read(dataKey(me.id), null, storeOf(me)));
        },
        view() { return snapshot().data; },
        save(data) {
            const me = FS.auth.current(); if (!me) return false;
            const normalized = normalize(data);
            const ok = write(dataKey(me.id), normalized, storeOf(me));
            if (!ok && FS.toast) FS.toast('Không lưu được dữ liệu – bộ nhớ trình duyệt đã đầy hoặc bị chặn.', 'error');

            if (!me.guest && me.id !== 'demo') {
                scheduleCloudPush(me, normalized);
            }

            document.dispatchEvent(new CustomEvent('fs:change'));
            return ok;
        },
        replace(data) { return this.save(data); },
        reset(withSample) { return this.save(withSample ? buildSampleData() : emptyData()); },
        isEmpty() { const d = this.view(); return !d.accounts.length && !d.transactions.length; },

        accounts() { return this.view().accounts; },
        activeAccounts(keepId) { return this.accounts().filter(a => a.status !== 'Tạm khóa' || a.id === keepId); },
        account(id) { return this.accounts().find(a => a.id === id); },
        balance(accountId, data) {
            data = data || this.view();
            const acc = data.accounts.find(a => a.id === accountId);
            if (!acc) return 0;
            return data.transactions.reduce((sum, t) => {
                if (t.type === 'thu' && t.accountId === accountId) return sum + t.amount;
                if (t.type === 'chi' && t.accountId === accountId) return sum - t.amount;
                if (t.type === 'chuyen') {
                    if (t.accountId === accountId) return sum - t.amount;
                    if (t.toAccountId === accountId) return sum + t.amount;
                }
                return sum;
            }, Number(acc.initial) || 0);
        },
        totalAssets() {
            const d = this.view();
            return d.accounts.filter(a => a.inReport !== false).reduce((s, a) => s + this.balance(a.id, d), 0);
        },
        saveAccount(acc) {
            const d = this.load();
            if (!acc.id) delete acc.id;
            if (!acc.id && !FS.isPro() && d.accounts.length >= 3) {
                throw new Error('Gói Free chỉ tạo tối đa 3 ví/tài khoản. Nâng cấp lên FinStart PRO để tạo không giới hạn!');
            }
            if (acc.id) d.accounts = d.accounts.map(a => (a.id === acc.id ? Object.assign({}, a, acc) : a));
            else d.accounts.push(Object.assign({ id: FS.uid(), status: 'Đang hoạt động', inReport: true }, acc));
            return this.save(d);
        },
        deleteAccount(id) {
            const d = this.load();
            const used = d.transactions.some(t => t.accountId === id || t.toAccountId === id);
            if (used) throw new Error('Tài khoản đã có giao dịch. Hãy xóa các giao dịch liên quan trước, hoặc chuyển trạng thái sang "Tạm khóa".');
            d.accounts = d.accounts.filter(a => a.id !== id);
            this.save(d);
        },
        transfer(fromId, toId, amount, note, date) {
            if (!fromId || !toId) throw new Error('Vui lòng chọn tài khoản nguồn và đích.');
            if (fromId === toId) throw new Error('Tài khoản nguồn và đích phải khác nhau.');
            this.saveTx({ type: 'chuyen', accountId: fromId, toAccountId: toId, amount, category: 'chuyen-khoan', note: note || 'Chuyển tiền nội bộ', date: date || FS.fmt.today(), time: FS.fmt.now() });
        },

        transactions() { return snapshot().sorted; },
        saveTx(tx) {
            const d = this.load();
            tx.amount = Math.abs(Math.round(Number(tx.amount) || 0));
            tx.accountId = resolveAccount(d, tx.accountId);
            if (!tx.id) delete tx.id;
            if (!tx.id && !FS.isPro()) {
                const ym = (tx.date || FS.fmt.today()).slice(0, 7);
                const countInMonth = d.transactions.filter(t => (t.date || '').slice(0, 7) === ym).length;
                if (countInMonth >= 30) {
                    throw new Error('Gói Free giới hạn 30 giao dịch/tháng. Nâng cấp FinStart PRO để ghi chép không giới hạn!');
                }
            }
            if (tx.id) d.transactions = d.transactions.map(t => (t.id === tx.id ? Object.assign({}, t, tx) : t));
            else d.transactions.push(Object.assign({ id: FS.uid(), time: FS.fmt.now(), createdAt: Date.now() }, tx));
            return this.save(d);
        },
        saveMany(list) {
            if (!FS.isPro()) {
                throw new Error('Tính năng Ghi chép hàng loạt chỉ dành cho gói FinStart PRO trở lên!');
            }
            const d = this.load();
            list.forEach(tx => d.transactions.push(Object.assign({ id: FS.uid(), time: FS.fmt.now(), createdAt: Date.now() }, tx,
                { amount: Math.abs(Math.round(tx.amount)), accountId: resolveAccount(d, tx.accountId) })));
            return this.save(d);
        },
        deleteTx(id) {
            const d = this.load();
            d.transactions = d.transactions.filter(t => t.id !== id);
            this.save(d);
        },

        summary(list) {
            const s = { thu: 0, chi: 0, count: list.length };
            list.forEach(t => { if (t.type === 'thu') s.thu += t.amount; if (t.type === 'chi') s.chi += t.amount; });
            s.net = s.thu - s.chi;
            return s;
        },
        byMonth(ym) { return this.transactions().filter(t => t.date.slice(0, 7) === ym); },
        months() {
            const set = new Set(this.transactions().map(t => t.date.slice(0, 7)));
            set.add(FS.fmt.today().slice(0, 7));
            return Array.from(set).sort().reverse();
        },

        isSampleOnly() {
            const d = this.view();
            if (!d.transactions.length) return false;
            const names = new Set(SAMPLE_ACCOUNTS.map(a => a.name));
            const sigs = sampleSignatures();
            return d.accounts.every(a => names.has(a.name)) && d.transactions.every(t => sigs.has(signature(t)));
        }
    };

    /* ========== 6. DỮ LIỆU MẪU & TÀI KHOẢN DEMO ========== */
    const SAMPLE_ACCOUNTS = [
        { key: 'cash',   name: 'Ví tiền mặt tiêu dùng',          type: 'Tiền mặt',            initial: 800000,  status: 'Đang hoạt động', note: 'Hạn mức gợi ý: 2.000.000 đ' },
        { key: 'vcb',    name: 'Vietcombank Thẻ sinh viên',      type: 'Tài khoản ngân hàng', initial: 2500000, status: 'Đang hoạt động', note: 'Thẻ liên kết sinh viên' },
        { key: 'momo',   name: 'Ví điện tử MoMo',                type: 'Ví điện tử',          initial: 300000,  status: 'Đang hoạt động', note: 'Hoàn tiền hằng tháng' },
        { key: 'saving', name: 'Quỹ tiết kiệm dự phòng cá nhân', type: 'Sổ tiết kiệm',        initial: 0,       status: 'Đang tích lũy',  note: 'Mục tiêu 3.000.000 đ' }
    ];
    const SAMPLE_MONTH = [
        [1,  'thu', 3000000, 'tro-cap', 'vcb',  'Gia đình gửi tiền', '08:00'],
        [2,  'chi', 1200000, 'nha-tro', 'vcb',  'Tiền trọ + điện nước', '09:30'],
        [3,  'chi', 35000,   'an-uong', 'cash', 'Phở bò sinh viên', '07:15'],
        [4,  'chi', 120000,  'hoc-tap', 'vcb',  'Mua giáo trình', '11:00'],
        [2,  'chuyen', 1100000, 'chuyen-khoan', 'vcb', 'Rút tiền ATM', '10:00', 'cash'],
        [3,  'chuyen', 300000,  'chuyen-khoan', 'vcb', 'Nạp ví MoMo', '10:05', 'momo'],
        [5,  'chuyen', 500000,  'chuyen-khoan', 'vcb', 'Trích quỹ dự phòng', '20:00', 'saving'],
        [6,  'chi', 45000,   'cafe',     'momo', 'Cafe học nhóm', '14:20'],
        [8,  'chi', 70000,   'di-lai',   'cash', 'Đổ xăng', '17:40'],
        [9,  'chi', 55000,   'an-uong',  'cash', 'Cơm trưa căng tin', '12:05'],
        [10, 'thu', 1500000, 'luong',    'vcb',  'Lương trợ giảng part-time', '14:20'],
        [12, 'chi', 85000,   'mua-sam',  'momo', 'Đồ dùng sinh hoạt trọ', '18:40'],
        [14, 'chi', 150000,  'giai-tri', 'momo', 'Xem phim cùng bạn', '19:30'],
        [16, 'chi', 420000,  'an-uong',  'cash', 'Đi chợ cả tuần', '07:50'],
        [18, 'chi', 39000,   'cafe',     'momo', 'Trà sữa', '15:10'],
        [20, 'chi', 70000,   'di-lai',   'cash', 'Đổ xăng', '17:00'],
        [22, 'chi', 250000,  'mua-sam',  'vcb',  'Áo khoác mới', '20:15'],
        [24, 'chi', 380000,  'an-uong',  'cash', 'Đi chợ cả tuần', '08:10'],
        [26, 'chi', 60000,   'hoc-tap',  'cash', 'In tài liệu ôn thi', '10:00']
    ];
    const SAMPLE_SCHOLARSHIP = [15, 'thu', 3000000, 'hoc-bong', 'vcb', 'Học bổng khuyến khích học tập', '18:30'];
    const SAMPLE_TODAY = [
        [0, 'chi', 35000, 'an-uong', 'cash', 'Ăn sáng', '07:30'],
        [0, 'chi', 45000, 'cafe', 'momo', 'Cafe làm bài nhóm', '09:15']
    ];
    const signature = t => [t.type, t.amount, t.category, t.note].join('|');
    let SIGS = null;
    function sampleSignatures() {
        if (!SIGS) SIGS = new Set(SAMPLE_MONTH.concat([SAMPLE_SCHOLARSHIP], SAMPLE_TODAY)
            .map(r => signature({ type: r[1], amount: r[2], category: r[3], note: r[5] })));
        return SIGS;
    }

    function buildSampleData() {
        const acc = {};
        SAMPLE_ACCOUNTS.forEach(a => {
            acc[a.key] = { id: FS.uid(), name: a.name, type: a.type, initial: a.initial, status: a.status, inReport: true, note: a.note };
        });
        const tx = [];
        const today = new Date();
        const todayIso = FS.fmt.iso(today);
        const add = (date, [, type, amount, category, from, note, time, to]) => {
            const iso = FS.fmt.iso(date);
            if (iso > todayIso) return;
            tx.push({ id: FS.uid(), type, amount, category, accountId: acc[from].id, toAccountId: to ? acc[to].id : undefined,
                      note, date: iso, time: time || '12:00', createdAt: Date.now() });
        };
        for (let back = 2; back >= 0; back--) {
            const y = today.getFullYear(), m = today.getMonth() - back;
            SAMPLE_MONTH.forEach(r => add(new Date(y, m, r[0]), r));
            if (back === 1) add(new Date(y, m, SAMPLE_SCHOLARSHIP[0]), SAMPLE_SCHOLARSHIP);
        }
        SAMPLE_TODAY.forEach(r => add(today, r));
        return {
            accounts: SAMPLE_ACCOUNTS.map(a => acc[a.key]),
            transactions: tx,
            settings: { monthlyBudget: 4500000, savingGoal: 3000000, savingGoalName: 'Quỹ dự phòng' }
        };
    }

    FS.DEMO = { email: 'demo@finstart.vn', password: 'finstart123' };

    let demoPromise = null;
    FS.ensureDemo = function () {
        if (FS.auth.users().some(u => u.email === FS.DEMO.email)) return Promise.resolve();
        if (demoPromise) return demoPromise;
        demoPromise = (async () => {
            const salt = FS.uid();
            const demo = {
                id: 'demo', name: 'Nguyễn Văn A', email: FS.DEMO.email, school: 'SV ĐHQG • K65',
                salt, passHash: await hashPassword(FS.DEMO.password, salt), plan: 'free', payments: [], createdAt: new Date().toISOString()
            };
            if (FS.auth.users().some(u => u.email === FS.DEMO.email)) return;
            write(KEY_USERS, FS.auth.users().concat(demo));
            write(dataKey(demo.id), buildSampleData());
        })().finally(() => { demoPromise = null; });
        return demoPromise;
    };
    FS.isDemo = me => !!(me && me.id === 'demo');

    /* ========== 7. XUẤT DỮ LIỆU ========== */
    function download(content, filename, mime) {
        const blob = new Blob([content], { type: mime });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }
    FS.download = download;

    const safeText = v => { const s = String(v == null ? '' : v); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; };
    const HEAD = ['Ngày', 'Giờ', 'Loại', 'Hạng mục', 'Tài khoản', 'Diễn giải', 'Số tiền (VND)'];

    function txRows(list) {
        const d = FS.db.view();
        const accName = id => (d.accounts.find(a => a.id === id) || {}).name || '';
        return list.map(t => ({
            'Ngày': FS.fmt.date(t.date),
            'Giờ': t.time || '',
            'Loại': t.type === 'thu' ? 'Thu' : t.type === 'chi' ? 'Chi' : 'Chuyển khoản',
            'Hạng mục': safeText(FS.category(t.category).name),
            'Tài khoản': safeText(t.type === 'chuyen' ? accName(t.accountId) + ' → ' + accName(t.toAccountId) : accName(t.accountId)),
            'Diễn giải': safeText(t.note || ''),
            'Số tiền (VND)': t.type === 'chi' ? -t.amount : t.amount
        }));
    }

    function requireProExport() {
        if (FS.isPro()) return true;
        const msg = 'Tính năng xuất báo cáo CSV/Excel chỉ dành cho gói FinStart PRO trở lên!';
        if (typeof FS.toast === 'function') FS.toast(msg, 'error');
        else alert(msg);
        return false;
    }

    FS.exportCSV = function (list, filename) {
        if (!requireProExport()) return;
        const rows = txRows(list);
        const esc = v => '"' + String(v).replace(/"/g, '""') + '"';
        const csv = [HEAD.map(esc).join(',')].concat(rows.map(r => HEAD.map(h => esc(r[h])).join(','))).join('\r\n');
        download('\uFEFF' + csv, (filename || 'finstart-giao-dich') + '.csv', 'text/csv;charset=utf-8');
    };

    FS.exportExcel = function (list, filename) {
        if (!requireProExport()) return;
        const rows = txRows(list);
        const asText = ['Ngày', 'Giờ'];
        const cell = (h, v) => '<td' + (asText.includes(h) ? ' style="mso-number-format:\'\\@\'"' : '') + '>' + FS.escape(v) + '</td>';
        const html = '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"></head><body><table border="1">' +
            '<tr>' + HEAD.map(h => '<th style="background:#006c49;color:#fff">' + FS.escape(h) + '</th>').join('') + '</tr>' +
            rows.map(r => '<tr>' + HEAD.map(h => cell(h, r[h])).join('') + '</tr>').join('') +
            '</table></body></html>';
        download('\uFEFF' + html, (filename || 'finstart-giao-dich') + '.xls', 'application/vnd.ms-excel;charset=utf-8');
    };

    /* ========== 8. TỰ ĐỘNG ĐỒNG BỘ KHI MỞ TRANG ========== */
    const initialUser = FS.auth.current();
    if (initialUser && !initialUser.guest && initialUser.id !== 'demo') {
        pullUserFromCloud(initialUser.email).then(cloudRecord => {
            if (!cloudRecord) return;
            if (cloudRecord.profile) {
                const others = FS.auth.users().filter(u => u.email !== initialUser.email);
                write(KEY_USERS, others.concat(cloudRecord.profile));
            }
            if (cloudRecord.data) {
                write(dataKey(initialUser.id), normalize(cloudRecord.data));
                document.dispatchEvent(new CustomEvent('fs:change'));
            }
        });
    }
})();
