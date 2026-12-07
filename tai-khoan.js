/* =====================================================================
   TRANG: TÀI KHOẢN – danh sách, lọc, thêm/sửa/xóa, chuyển tiền, sao kê
   ===================================================================== */
(function () {
    'use strict';
    const FS = window.FS;
    if (!FS.auth.current()) return;
    const $ = id => document.getElementById(id);
    const ICON = { 'Tiền mặt': '💵', 'Tài khoản ngân hàng': '🏦', 'Ví điện tử': '📱', 'Sổ tiết kiệm': '🐷' };
    // Gợi ý tên khi tạo nhanh theo loại (chỉ là chữ gợi ý trong ô nhập, không tự lưu)
    const NAME_HINT = { 'Tiền mặt': 'Ví tiền mặt', 'Tài khoản ngân hàng': 'Ví dụ: Vietcombank thẻ sinh viên', 'Ví điện tử': 'Ví dụ: Ví MoMo', 'Sổ tiết kiệm': 'Ví dụ: Quỹ dự phòng' };
    let tab = 'all';

    $('typeFilter').innerHTML += FS.ACCOUNT_TYPES.map(t => `<option value="${t}">${t}</option>`).join('');
    $('accType').innerHTML = FS.ACCOUNT_TYPES.map(t => `<option>${t}</option>`).join('');

    /* ---------- 1. Hiển thị bảng ---------- */
    function render() {
        const d = FS.db.view();
        const q = $('accSearch').value.trim().toLowerCase();
        const type = $('typeFilter').value;
        const rep = $('reportFilter').value;
        const all = d.accounts;

        $('countAll').textContent = all.filter(a => a.status !== 'Tạm khóa').length;
        $('countSaving').textContent = all.filter(a => a.type === 'Sổ tiết kiệm').length;
        $('countLocked').textContent = all.filter(a => a.status === 'Tạm khóa').length;
        $('totalAssets').innerHTML = FS.fmt.money(FS.db.totalAssets()).replace(' đ', '') + ' <small>đ</small>';

        const list = all.filter(a =>
            (tab === 'all' ? a.status !== 'Tạm khóa' : tab === 'saving' ? a.type === 'Sổ tiết kiệm' : a.status === 'Tạm khóa') &&
            (type === 'all' || a.type === type) &&
            (rep === 'all' || (rep === 'yes') === (a.inReport !== false)) &&
            (!q || (a.name + ' ' + (a.note || '')).toLowerCase().includes(q)));

        // Đếm số giao dịch mỗi ví 1 lần (trước đây lọc lại toàn bộ giao dịch cho từng dòng)
        const counts = {};
        d.transactions.forEach(t => {
            counts[t.accountId] = (counts[t.accountId] || 0) + 1;
            if (t.toAccountId) counts[t.toAccountId] = (counts[t.toAccountId] || 0) + 1;
        });

        $('accRows').innerHTML = list.map(a => {
            const bal = FS.db.balance(a.id, d);
            const statusCls = a.status === 'Đang hoạt động' ? 'badge-green' : a.status === 'Đang tích lũy' ? 'badge-blue' : 'badge-red';
            const id = FS.escape(a.id);
            return `<tr class="${a.inReport === false ? 'is-muted' : ''}">
              <td><div class="acc-name"><span class="acc-icon">${ICON[a.type] || '💳'}</span><div><strong>${FS.escape(a.name)}</strong><small>${FS.escape(a.note || (counts[a.id] || 0) + ' giao dịch')}</small></div></div></td>
              <td class="num balance ${bal < 0 ? 'negative' : ''}"><strong>${FS.fmt.money(bal)}</strong><small>Ban đầu: ${FS.fmt.money(a.initial)}</small></td>
              <td><span class="badge ${statusCls}">${FS.escape(a.status)}</span></td>
              <td>${FS.escape(a.type)}</td>
              <td class="actions"><div class="row-actions">
                <button class="btn btn-light" type="button" data-act="transfer" data-id="${id}">${a.type === 'Sổ tiết kiệm' ? 'Nạp tiền' : 'Chuyển'}</button>
                <button class="btn btn-outline" type="button" data-act="statement" data-id="${id}">Sao kê</button>
                <button class="btn btn-outline" type="button" data-act="edit" data-id="${id}">Sửa</button>
                <button class="icon-btn danger" type="button" data-act="delete" data-id="${id}" aria-label="Xóa ${FS.escape(a.name)}">${FS.icon('trash')}</button>
              </div></td>
            </tr>`;
        }).join('');

        const empty = $('accEmpty');
        empty.hidden = list.length > 0;
        $('accTable').hidden = list.length === 0;
        if (!all.length) {
            // Người dùng mới: chưa có ví nào → hướng dẫn tạo ví đầu tiên theo loại
            empty.innerHTML = '<strong>Bạn chưa có tài khoản / ví nào</strong>' +
                '<p>Thêm nơi bạn đang giữ tiền để FinStart tính số dư và tổng tài sản. Chọn nhanh một loại:</p>' +
                '<div class="preset-list">' + FS.ACCOUNT_TYPES.map(t =>
                    `<button class="btn btn-outline" type="button" data-preset="${t}">${ICON[t]} ${t}</button>`).join('') + '</div>';
        } else if (!list.length) {
            empty.innerHTML = '<strong>Không có tài khoản phù hợp</strong>Thử đổi bộ lọc, chọn tab khác hoặc thêm tài khoản mới.';
        }
        $('accCount').textContent = 'Tổng số: ' + list.length + ' tài khoản';
    }

    /* ---------- 2. Lọc & tab ---------- */
    document.querySelector('.tabs').addEventListener('click', e => {
        const b = e.target.closest('.tab'); if (!b) return;
        tab = b.dataset.tab;
        document.querySelectorAll('.tab').forEach(t => { t.classList.toggle('active', t === b); t.setAttribute('aria-selected', String(t === b)); });
        render();
    });
    ['accSearch', 'typeFilter', 'reportFilter'].forEach(id => $(id).addEventListener('input', render));
    $('resetBtn').addEventListener('click', () => {
        $('accSearch').value = ''; $('typeFilter').value = 'all'; $('reportFilter').value = 'all';
        render();
    });

    /* ---------- 3. Thêm / sửa ---------- */
    const form = $('accForm');
    function openAcc(acc) {
        acc = acc || {};
        form.reset();
        $('accTitle').textContent = acc.id ? 'Sửa tài khoản' : 'Thêm tài khoản';
        form.accId.value = acc.id || '';
        form.accName.value = acc.name || '';
        form.accType.value = acc.type || 'Tiền mặt';
        form.accStatus.value = acc.status || (acc.type === 'Sổ tiết kiệm' ? 'Đang tích lũy' : 'Đang hoạt động');
        form.accName.placeholder = NAME_HINT[form.accType.value] || '';
        form.accInitial.value = acc.initial ? Number(acc.initial).toLocaleString('vi-VN') : '';
        form.accNote.value = acc.note || '';
        form.accReport.checked = acc.inReport !== false;
        FS.openModal('accModal');
    }
    $('addBtn').addEventListener('click', () => openAcc());
    $('accEmpty').addEventListener('click', e => {
        const b = e.target.closest('[data-preset]');
        if (b) openAcc({ type: b.dataset.preset });
    });
    form.accType.addEventListener('change', () => {
        form.accName.placeholder = NAME_HINT[form.accType.value] || '';
        if (form.accType.value === 'Sổ tiết kiệm' && !form.accId.value) form.accStatus.value = 'Đang tích lũy';
    });
    form.accInitial.addEventListener('blur', () => {
        const n = FS.fmt.parseMoney(form.accInitial.value);
        if (!isNaN(n) && n > 0 && n <= FS.MAX_AMOUNT) form.accInitial.value = n.toLocaleString('vi-VN');
    });

    form.addEventListener('submit', e => {
        e.preventDefault();
        const id = form.accId.value;
        const name = form.accName.value.trim();
        const initial = form.accInitial.value.trim() ? FS.fmt.parseMoney(form.accInitial.value) : 0;
        if (!name) { FS.toast('Vui lòng nhập tên tài khoản.', 'error'); form.accName.focus(); return; }
        if (FS.db.accounts().some(a => a.id !== id && a.name.trim().toLowerCase() === name.toLowerCase())) {
            FS.toast('Đã có tài khoản tên "' + name + '". Hãy đặt tên khác để dễ phân biệt.', 'error'); form.accName.focus(); return;
        }
        if (isNaN(initial) || initial < 0 || initial > FS.MAX_AMOUNT) { FS.toast('Số dư ban đầu không hợp lệ (0 – 10 tỷ đồng).', 'error'); form.accInitial.focus(); return; }
        const ok = FS.db.saveAccount({
            id: id || undefined, name, initial,
            type: form.accType.value, status: form.accStatus.value,
            note: form.accNote.value.trim(), inReport: form.accReport.checked
        });
        if (!ok) return;
        FS.closeModal('accModal');
        FS.toast(id ? 'Đã cập nhật tài khoản.' : 'Đã thêm tài khoản "' + name + '".', 'success');
    });

    /* ---------- 4. Chuyển tiền ---------- */
    const tf = $('transferForm');
    function openTransfer(fromId) {
        const accs = FS.db.accounts().filter(a => a.status !== 'Tạm khóa');
        if (accs.length < 2) { FS.toast('Cần ít nhất 2 tài khoản đang hoạt động để chuyển tiền.', 'error'); return; }
        const opts = accs.map(a => `<option value="${FS.escape(a.id)}">${FS.escape(a.name)} (${FS.fmt.money(FS.db.balance(a.id))})</option>`).join('');
        tf.from.innerHTML = opts; tf.to.innerHTML = opts;
        tf.reset();
        const target = FS.db.account(fromId);
        if (target && target.type === 'Sổ tiết kiệm' && target.status !== 'Tạm khóa') {   // "Nạp tiền" vào sổ tiết kiệm
            tf.to.value = fromId;
            tf.from.value = accs.find(a => a.id !== fromId).id;
            tf.note.value = 'Nạp vào quỹ tiết kiệm';
        } else {
            if (fromId && accs.some(a => a.id === fromId)) tf.from.value = fromId;
            tf.to.value = (accs.find(a => a.id !== tf.from.value) || {}).id;
        }
        tf.date.value = FS.fmt.today();
        FS.openModal('transferModal');
    }
    $('transferBtn').addEventListener('click', () => openTransfer());
    tf.addEventListener('submit', async e => {
        e.preventDefault();
        const amount = FS.fmt.parseMoney(tf.amount.value);
        const err = FS.amountError(amount);
        if (err) { FS.toast(err, 'error'); tf.amount.focus(); return; }
        if (tf.from.value === tf.to.value) { FS.toast('Tài khoản nguồn và đích phải khác nhau.', 'error'); return; }
        // Cảnh báo khi số dư nguồn không đủ (vẫn cho ghi nhận nếu người dùng xác nhận)
        const from = FS.db.account(tf.from.value);
        const bal = FS.db.balance(tf.from.value);
        if (from && amount > bal && !(await FS.confirm('Số dư "' + from.name + '" hiện chỉ còn ' + FS.fmt.money(bal) +
            ', ít hơn số tiền chuyển. Vẫn ghi nhận giao dịch này?', 'Vẫn chuyển', { tone: 'primary', title: 'Số dư không đủ' }))) return;
        try {
            FS.db.transfer(tf.from.value, tf.to.value, amount, tf.note.value.trim(), tf.date.value);
            FS.closeModal('transferModal');
            FS.toast('Đã chuyển ' + FS.fmt.money(amount) + '.', 'success');
        } catch (ex) { FS.toast(ex.message, 'error'); }
    });

    /* ---------- 5. Hành động trên từng dòng ---------- */
    $('accRows').addEventListener('click', async e => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const acc = FS.db.account(b.dataset.id);
        if (!acc) return;
        if (b.dataset.act === 'edit') openAcc(acc);
        if (b.dataset.act === 'transfer') openTransfer(acc.id);
        if (b.dataset.act === 'statement') {
            const list = FS.db.transactions().filter(t => t.accountId === acc.id || t.toAccountId === acc.id);
            if (!list.length) { FS.toast('Tài khoản chưa có giao dịch.', 'error'); return; }
            const slug = acc.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            FS.exportCSV(list, 'sao-ke-' + (slug || 'tai-khoan'));
            FS.toast('Đã tải sao kê ' + acc.name + '.', 'success');
        }
        if (b.dataset.act === 'delete') {
            if (!(await FS.confirm('Xóa tài khoản "' + acc.name + '"?', 'Xóa'))) return;
            try { FS.db.deleteAccount(acc.id); FS.toast('Đã xóa tài khoản.', 'success'); }
            catch (ex) { FS.toast(ex.message, 'error'); }
        }
    });

    document.addEventListener('fs:change', render);
    render();

    // Mở sẵn popup "Thêm tài khoản" khi đi từ link …/tai-khoan.html#them (hướng dẫn bắt đầu, form ghi chép)
    if (location.hash === '#them') {
        setTimeout(() => openAcc(), 50);
        history.replaceState(null, '', location.pathname + location.search);
    }
})();
