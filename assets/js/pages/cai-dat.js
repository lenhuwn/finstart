(function () {
    'use strict';
    const FS = window.FS;
    if (!FS.auth.current()) return;
    const $ = id => document.getElementById(id);
    const isGuest = FS.auth.isGuest();
    const MIN_PASS = 6;
    const fmtNum = n => (Number(n) > 0 ? Number(n).toLocaleString('vi-VN') : '');   // 0 = chưa đặt → để trống
    const dmy = FS.fmt.day;   // dd/mm/yyyy

    /* ---------- 1. Hồ sơ ---------- */
    function renderProfile() {
        const me = FS.auth.current();
        $('bigAvatar').textContent = FS.initial(me.name);
        $('pName').textContent = me.name;
        const joined = me.createdAt ? new Date(me.createdAt) : null;
        $('pSince').textContent = joined && !isNaN(joined)
            ? 'Thành viên từ ' + dmy(joined)
            : 'Thành viên FinStart';
        $('planBadge').textContent = FS.plan(me.plan).name;
        const f = $('profileForm');
        f.fullName.value = me.name;
        f.school.value = me.school || '';
        $('sEmail').value = isGuest ? 'Chế độ khách – chưa có email' : me.email;
    }
    $('profileForm').addEventListener('submit', e => {
        e.preventDefault();
        const f = e.target;
        const name = f.fullName.value.trim();
        if (name.length < 2) { FS.toast('Họ tên cần ít nhất 2 ký tự.', 'error'); f.fullName.focus(); return; }
        FS.auth.updateProfile({ name, school: f.school.value.trim() });
        renderProfile();
        FS.refreshLayout();   // cập nhật tên trên sidebar ngay, không cần tải lại trang
        FS.toast('Đã lưu hồ sơ.', 'success');
    });

    /* ---------- 2. Ngân sách & mục tiêu ---------- */
    function renderBudget() {
        const s = FS.db.view().settings;
        const f = $('budgetForm');
        f.budget.value = fmtNum(s.monthlyBudget);
        f.goal.value = fmtNum(s.savingGoal);
        f.goalName.value = s.savingGoalName || '';
    }
    ['budget', 'goal'].forEach(name => {
        const input = $('budgetForm').elements[name];
        input.addEventListener('blur', () => { const n = FS.fmt.parseMoney(input.value); if (n > 0 && n <= FS.MAX_AMOUNT) input.value = fmtNum(n); });
    });
    $('budgetForm').addEventListener('submit', e => {
        e.preventDefault();
        const f = e.target;
        const read = v => (String(v).trim() ? FS.fmt.parseMoney(v) : 0);   // để trống = 0 (chưa đặt)
        const budget = read(f.budget.value);
        const goal = read(f.goal.value);
        const bad = n => isNaN(n) || n < 0 || n > FS.MAX_AMOUNT;
        if (bad(budget)) { FS.toast('Ngân sách không hợp lệ (ví dụ: 4.000.000 hoặc 4tr).', 'error'); f.budget.focus(); return; }
        if (bad(goal)) { FS.toast('Số tiền mục tiêu không hợp lệ.', 'error'); f.goal.focus(); return; }
        const d = FS.db.load();
        d.settings.monthlyBudget = budget;
        d.settings.savingGoal = goal;
        d.settings.savingGoalName = f.goalName.value.trim() || (goal ? 'Quỹ dự phòng' : '');
        if (!FS.db.save(d)) return;
        renderBudget();
        FS.toast('Đã lưu ngân sách & mục tiêu.', 'success');
    });

    /* ---------- 3. Mật khẩu ---------- */
    const pf = $('passForm');
    function setError(name, msg) {
        const el = pf.querySelector('[data-for="' + name + '"]');
        if (el) el.textContent = msg || '';
        pf.elements[name].classList.toggle('is-invalid', !!msg);
        pf.elements[name].setAttribute('aria-invalid', String(!!msg));
        return !msg;
    }
    // Nút "Hiện / Ẩn" mật khẩu
    pf.addEventListener('click', e => {
        const b = e.target.closest('[data-toggle-pass]'); if (!b) return;
        const input = b.parentElement.querySelector('input');
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        b.textContent = show ? 'Ẩn' : 'Hiện';
        b.setAttribute('aria-pressed', String(show));
        b.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
    });
    pf.addEventListener('input', e => { if (e.target.classList.contains('is-invalid')) setError(e.target.name, ''); });
    pf.addEventListener('submit', async e => {
        e.preventDefault();
        const f = pf.elements;
        const oldPass = f.oldPass.value, newPass = f.newPass.value;
        let ok = setError('oldPass', oldPass ? '' : 'Vui lòng nhập mật khẩu hiện tại.');
        ok = setError('newPass', newPass.length < MIN_PASS ? 'Mật khẩu mới cần ít nhất ' + MIN_PASS + ' ký tự.'
            : newPass === oldPass ? 'Mật khẩu mới phải khác mật khẩu hiện tại.' : '') && ok;
        ok = setError('newPass2', f.newPass2.value === newPass ? '' : 'Mật khẩu nhập lại không khớp.') && ok;
        if (!ok) { const bad = pf.querySelector('.is-invalid'); if (bad) bad.focus(); return; }

        const btn = pf.querySelector('[type=submit]');
        btn.disabled = true;
        try {
            await FS.auth.changePassword(oldPass, newPass);
            pf.reset();
            FS.toast('Đổi mật khẩu thành công.', 'success');
        } catch (err) {
            // Đưa lỗi về đúng ô để người dùng biết cần sửa chỗ nào
            if (/hiện tại không đúng/.test(err.message)) { setError('oldPass', err.message); f.oldPass.focus(); }
            else if (/phải khác/.test(err.message)) { setError('newPass', err.message); f.newPass.focus(); }
            else FS.toast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });

    /* ---------- 4. Dữ liệu ---------- */
    function renderStats() {
        const d = FS.db.view();
        $('dataStats').textContent = 'Bạn đang có ' + d.accounts.length + ' tài khoản và ' + d.transactions.length +
            ' giao dịch. Dữ liệu được lưu trên trình duyệt này – hãy tải bản sao lưu định kỳ.';
    }
    $('backupBtn').addEventListener('click', () => {
        const me = FS.auth.current();
        const payload = { app: 'FinStart', version: 1, exportedAt: new Date().toISOString(), user: { name: me.name, email: me.email }, data: FS.db.view() };
        FS.download(JSON.stringify(payload, null, 2), 'finstart-sao-luu-' + FS.fmt.today() + '.json', 'application/json');
        FS.toast('Đã tải bản sao lưu.', 'success');
    });

    /* Chuẩn hóa file sao lưu trước khi ghi vào máy: loại bỏ giá trị lạ
       (id chứa ký tự đặc biệt, loại/trạng thái không hợp lệ, số tiền NaN…)
       để dữ liệu hỏng không làm vỡ giao diện các trang. */
    function sanitizeBackup(data) {
        const usedIds = new Set();
        const uniqueId = (raw, prefix) => {
            let id = String(raw == null ? '' : raw).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
            if (!id) id = prefix + Math.random().toString(36).slice(2, 8);
            while (usedIds.has(id)) id += '-' + Math.random().toString(36).slice(2, 5);
            usedIds.add(id);
            return id;
        };
        const num = (v, fallback) => {
            const n = Number(v);
            return isFinite(n) && n >= 0 && n <= FS.MAX_AMOUNT ? n : fallback;
        };

        const idMap = {};   // id gốc → id đã làm sạch (giữ đúng liên kết giao dịch ↔ tài khoản)
        const accounts = data.accounts.map((raw, i) => {
            const a = raw && typeof raw === 'object' ? raw : {};
            const id = uniqueId(a.id, 'acc');
            idMap[String(a.id)] = id;
            return {
                id,
                name: String(a.name || 'Tài khoản ' + (i + 1)).slice(0, 120),
                type: FS.ACCOUNT_TYPES.includes(a.type) ? a.type : 'Tiền mặt',
                initial: num(a.initial, 0),
                status: FS.ACCOUNT_STATUS.includes(a.status) ? a.status : 'Đang hoạt động',
                inReport: a.inReport !== false,
                note: String(a.note == null ? '' : a.note).slice(0, 300)
            };
        });
        // Có giao dịch mà không có ví nào → tạo 1 ví tiền mặt để giao dịch có chỗ gắn vào
        if (!accounts.length && data.transactions.length) {
            accounts.push({ id: uniqueId('', 'acc'), name: 'Ví tiền mặt', type: 'Tiền mặt', initial: 0,
                status: 'Đang hoạt động', inReport: true, note: '' });
        }

        const accIds = new Set(accounts.map(a => a.id));
        const mapAcc = raw => { const id = idMap[String(raw)]; return accIds.has(id) ? id : null; };
        const today = FS.fmt.today();
        const transactions = data.transactions.map(raw => {
            const t = raw && typeof raw === 'object' ? raw : {};
            let type = ['thu', 'chi', 'chuyen'].includes(t.type) ? t.type : 'chi';
            const accountId = mapAcc(t.accountId) || accounts[0].id;
            const amount = Math.abs(Number(t.amount));
            let toAccountId;
            if (type === 'chuyen') {
                toAccountId = mapAcc(t.toAccountId);
                if (!toAccountId || toAccountId === accountId) { type = 'chi'; toAccountId = undefined; } // chuyển khoản không hợp lệ → ghi là chi
            }
            return {
                id: uniqueId(t.id, 'tx'),
                type,
                amount: isFinite(amount) && amount <= FS.MAX_AMOUNT ? amount : 0,
                category: String(t.category == null ? 'chi-khac' : t.category).slice(0, 40),
                accountId,
                toAccountId,
                note: String(t.note == null ? '' : t.note).slice(0, 300),
                date: /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : today,
                time: /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time) ? t.time : '12:00',
                createdAt: num(t.createdAt, Date.now())
            };
        });

        const s = data.settings && typeof data.settings === 'object' ? data.settings : {};
        return {
            accounts,
            transactions,
            settings: {
                monthlyBudget: num(s.monthlyBudget, 0),
                savingGoal: num(s.savingGoal, 0),
                savingGoalName: String(s.savingGoalName || '').slice(0, 80)
            }
        };
    }

    $('restoreFile').addEventListener('change', e => {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) { FS.toast('File quá lớn (tối đa 5 MB).', 'error'); e.target.value = ''; return; }
        const reader = new FileReader();
        reader.onload = async () => {
            try {
                const json = JSON.parse(reader.result);
                const data = json && json.data ? json.data : json;
                if (!data || !Array.isArray(data.accounts) || !Array.isArray(data.transactions)) throw new Error('File không đúng định dạng sao lưu FinStart.');
                const clean = sanitizeBackup(data);
                if (!(await FS.confirm('Khôi phục sẽ thay thế toàn bộ dữ liệu hiện tại bằng ' + clean.accounts.length + ' tài khoản và ' +
                    clean.transactions.length + ' giao dịch trong file. Tiếp tục?', 'Khôi phục', { tone: 'primary', title: 'Khôi phục dữ liệu' }))) return;
                if (FS.db.replace(clean)) FS.toast('Khôi phục dữ liệu thành công.', 'success');
            } catch (err) {
                FS.toast(err instanceof SyntaxError ? 'File không phải JSON hợp lệ.' : (err.message || 'Không đọc được file.'), 'error');
            } finally {
                e.target.value = '';   // cho phép chọn lại cùng một file
            }
        };
        reader.onerror = () => { FS.toast('Không đọc được file.', 'error'); e.target.value = ''; };
        reader.readAsText(file);
    });
    $('exportAllBtn').addEventListener('click', () => {
        const list = FS.db.transactions();
        if (!list.length) return FS.toast('Chưa có giao dịch để xuất.', 'error');
        FS.exportExcel(list, 'finstart-toan-bo-giao-dich');
        FS.toast('Đã xuất ' + list.length + ' giao dịch.', 'success');
    });
    $('sampleBtn').addEventListener('click', async () => {
        const msg = FS.db.isEmpty()
            ? 'Nạp dữ liệu mẫu 3 tháng (4 ví, khoảng 60 giao dịch) để xem thử các tính năng? Bạn có thể xóa ở Tổng quan hoặc mục Vùng nguy hiểm.'
            : 'Thay TOÀN BỘ dữ liệu hiện tại bằng dữ liệu mẫu (3 tháng gần nhất)? Dữ liệu của bạn sẽ bị ghi đè – hãy tải bản sao lưu trước.';
        if (!(await FS.confirm(msg, 'Nạp dữ liệu mẫu', { tone: FS.db.isEmpty() ? 'primary' : 'danger', title: 'Nạp dữ liệu mẫu' }))) return;
        FS.db.reset(true);
        FS.toast('Đã nạp dữ liệu mẫu.', 'success');
    });

    /* ---------- 5. Gói dịch vụ & thanh toán ---------- */
    function renderBilling() {
        const me = FS.auth.current();
        const plan = FS.plan(me.plan);
        const paid = plan.price > 0;
        $('planName').textContent = plan.name + (paid ? ' – ' + FS.fmt.money(plan.price) + '/tháng' : ' – Miễn phí');
        const status = $('planStatus');
        status.textContent = isGuest ? 'Chế độ khách' : paid ? 'Đang hoạt động' : 'Miễn phí';
        status.className = 'badge ' + (paid ? 'badge-green' : '');
        $('planDesc').textContent = isGuest
            ? 'Tạo tài khoản để nâng cấp gói và lưu lịch sử thanh toán.'
            : paid
                ? (me.planExpiresAt
                    ? 'Kích hoạt ngày ' + dmy(me.planStartedAt) + ' · hiệu lực đến ' + dmy(me.planExpiresAt) + '. Hết hạn mà chưa gia hạn, tài khoản tự về gói miễn phí.'
                    : 'Gói đang hoạt động.')
                : 'Ghi chép thu chi không giới hạn và quản lý ví cơ bản. Nâng cấp để dùng các tính năng AI nâng cao.';
        const up = $('planUpgradeBtn');
        if (isGuest) { up.textContent = 'Tạo tài khoản'; up.href = '../dang-nhap.html?tab=register'; up.dataset.action = 'leave-guest'; }
        else if (paid) { up.textContent = 'Gia hạn thêm 1 tháng'; up.href = '../san-pham.html?checkout=' + plan.id + '#bang-gia'; }
        else { up.textContent = 'Nâng cấp gói'; up.href = '../san-pham.html#bang-gia'; }
        $('planCancelBtn').hidden = !paid;

        // Gộp biên lai trong hồ sơ + biên lai cũ (bản trước lưu trong dữ liệu ví), mới nhất lên đầu
        const legacy = (FS.db.view().payments || []).map(p => Object.assign({}, p, {
            paidAt: p.paidAt || (p.date ? p.date + 'T' + (p.time || '00:00') : ''),
            detail: p.detail || p.method
        }));
        const seen = new Set();
        const pays = (me.payments || []).concat(legacy)
            .filter(p => p && !seen.has(p.id) && seen.add(p.id))
            .sort((a, b) => String(b.paidAt).localeCompare(String(a.paidAt)));
        $('payRows').innerHTML = pays.map(p => `<tr>
            <td><code>${FS.escape(p.id)}</code></td>
            <td>${FS.fmt.dateTime(p.paidAt)}</td>
            <td>${FS.escape(FS.plan(p.plan).name)}${p.renew ? ' <small class="text-muted">(gia hạn)</small>' : ''}</td>
            <td>${FS.escape(p.detail || p.method)}</td>
            <td class="num">${FS.fmt.money(p.amount)}</td>
            <td><span class="badge badge-green">Thành công</span></td></tr>`).join('');
        $('payRows').closest('.table-wrap').hidden = !pays.length;
        $('payEmpty').hidden = pays.length > 0;
    }
    $('planCancelBtn').addEventListener('click', async () => {
        const me = FS.auth.current();
        if (!(await FS.confirm('Chuyển về gói Sinh viên Khởi đầu? Tính năng của gói ' + FS.plan(me.plan).name +
            ' sẽ dừng ngay, phí đã thanh toán không được hoàn lại.', 'Về gói miễn phí', { title: 'Hủy gói trả phí' }))) return;
        FS.auth.cancelPlan();
        renderBilling(); renderProfile(); FS.refreshLayout();
        FS.toast('Đã chuyển về gói Sinh viên Khởi đầu.', 'success');
    });

    /* ---------- 6. Vùng nguy hiểm ---------- */
    $('clearBtn').addEventListener('click', async () => {
        if (!FS.db.view().transactions.length) { FS.toast('Chưa có giao dịch nào để xóa.', 'error'); return; }
        if (!(await FS.confirm('Xóa TOÀN BỘ giao dịch? Các tài khoản / ví vẫn được giữ lại.', 'Xóa tất cả'))) return;
        const d = FS.db.load();
        d.transactions = [];
        FS.db.save(d);
        FS.toast('Đã xóa toàn bộ giao dịch.', 'success');
    });
    $('deleteBtn').addEventListener('click', async () => {
        const msg = isGuest
            ? 'Thoát chế độ khách? Toàn bộ dữ liệu dùng thử trong tab này sẽ bị xóa.'
            : 'Xóa vĩnh viễn tài khoản FinStart và mọi dữ liệu? Không thể hoàn tác.';
        if (!(await FS.confirm(msg, isGuest ? 'Thoát' : 'Xóa tài khoản'))) return;
        FS.auth.deleteAccount();
        location.replace('../../index.html');
    });

    /* ---------- 7. Chế độ khách: ẩn phần chỉ dành cho tài khoản thật ---------- */
    if (isGuest) {
        $('bao-mat').hidden = true;
        $('deleteBtn').textContent = 'Thoát chế độ khách';
    }

    document.addEventListener('fs:change', () => { renderStats(); renderBudget(); });
    renderProfile(); renderBudget(); renderStats(); renderBilling();
})();
