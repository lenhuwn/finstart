/* =====================================================================
   TRANG: GHI CHÉP THU CHI – thống kê tháng, bảng, lọc, phân trang,
   thêm/sửa/xóa, ghi chép hàng loạt, xuất báo cáo
   ===================================================================== */
(function () {
    'use strict';
    const FS = window.FS;
    if (!FS.auth.current()) return;
    const $ = id => document.getElementById(id);
    const PER_PAGE = 10;
    let page = 1;
    let filtered = [];

    function accName(d, id) { return (d.accounts.find(a => a.id === id) || {}).name || '—'; }

    /* ---------- 1. Thống kê ---------- */
    function renderStats() {
        const list = FS.db.byMonth(FS.fmt.today().slice(0, 7));
        const s = FS.db.summary(list);
        $('sumIn').textContent = FS.fmt.money(s.thu);
        $('sumOut').textContent = FS.fmt.money(s.chi);
        $('sumBal').textContent = FS.fmt.money(FS.db.totalAssets());
        $('cntIn').textContent = list.filter(t => t.type === 'thu').length + ' khoản thu';
        $('cntOut').textContent = list.filter(t => t.type === 'chi').length + ' khoản chi';
    }

    /* ---------- 2. Bảng ---------- */
    function applyFilter() {
        const q = $('search').value.trim().toLowerCase();
        let from = $('fromDate').value, to = $('toDate').value;
        if (from && to && from > to) [from, to] = [to, from];   // chọn ngược khoảng ngày → tự đảo lại
        const d = FS.db.view();
        filtered = FS.db.transactions().filter(t => {
            if (from && t.date < from) return false;
            if (to && t.date > to) return false;
            if (!q) return true;
            const text = [t.note, FS.category(t.category).name, accName(d, t.accountId), accName(d, t.toAccountId), String(t.amount)].join(' ').toLowerCase();
            return text.includes(q);
        });
    }

    function renderTable() {
        const d = FS.db.view();
        const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
        page = Math.min(page, pages);
        const slice = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

        $('rows').innerHTML = slice.map(t => {
            const c = FS.category(t.category);
            const cls = t.type === 'thu' ? 'money-in' : t.type === 'chi' ? 'money-out' : '';
            const acc = t.type === 'chuyen' ? accName(d, t.accountId) + ' → ' + accName(d, t.toAccountId) : accName(d, t.accountId);
            const id = FS.escape(t.id);
            return `<tr>
              <td class="cell-time"><strong>${FS.fmt.date(t.date)}</strong>${t.time || ''}</td>
              <td><span class="cat-chip ${t.type === 'thu' ? 'thu' : ''}">${c.emoji} ${c.name}</span></td>
              <td>${FS.escape(acc)}</td>
              <td class="cell-note" title="${FS.escape(t.note)}">${FS.escape(t.note || '—')}</td>
              <td class="num ${cls}">${FS.fmt.signed(t.amount, t.type)}</td>
              <td class="actions">
                ${t.type !== 'chuyen' ? `<button class="icon-btn" type="button" data-act="edit" data-id="${id}" aria-label="Sửa giao dịch">${FS.icon('edit')}</button>` : ''}
                <button class="icon-btn danger" type="button" data-act="delete" data-id="${id}" aria-label="Xóa giao dịch">${FS.icon('trash')}</button>
              </td></tr>`;
        }).join('');

        const empty = $('empty');
        empty.hidden = filtered.length > 0;
        $('tableWrap').hidden = filtered.length === 0;
        if (!d.transactions.length) {
            empty.innerHTML = '<strong>Bạn chưa có ghi chép nào</strong>' +
                '<p>Ghi lại khoản thu (trợ cấp, lương part-time, học bổng…) hoặc khoản chi đầu tiên – số liệu sẽ tự cập nhật vào Tổng quan và Lịch sử giao dịch.' +
                (d.accounts.length ? '' : ' Bạn chưa có ví nào: FinStart sẽ tạo "Ví tiền mặt" khi bạn lưu.') + '</p>' +
                '<button class="btn btn-primary" type="button" data-empty="add">＋ Thêm ghi chép đầu tiên</button>';
        } else {
            empty.innerHTML = '<strong>Không có ghi chép phù hợp</strong><p>Thử từ khóa khác hoặc xóa bộ lọc ngày.</p>' +
                '<button class="btn btn-outline" type="button" data-empty="clear">Xóa lọc</button>';
        }
        $('pageInfo').textContent = 'Tổng số: ' + filtered.length + ' giao dịch';

        let html = `<span>Trang ${page} / ${pages}</span><button type="button" data-p="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Trước</button>`;
        for (let i = 1; i <= pages; i++) {
            if (pages > 7 && Math.abs(i - page) > 2 && i !== 1 && i !== pages) { if (!html.endsWith('…')) html += '…'; continue; }
            html += `<button type="button" data-p="${i}" class="${i === page ? 'current' : ''}"${i === page ? ' aria-current="page"' : ''}>${i}</button>`;
        }
        html += `<button type="button" data-p="${page + 1}" ${page >= pages ? 'disabled' : ''}>Sau</button>`;
        $('pager').innerHTML = html;
    }

    function refresh(resetPage) {
        if (resetPage) page = 1;
        applyFilter(); renderStats(); renderTable();
    }
    function clearFilters() { $('search').value = ''; $('fromDate').value = ''; $('toDate').value = ''; refresh(true); }

    $('pager').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b && !b.disabled) { page = Number(b.dataset.p); renderTable(); } });
    ['search', 'fromDate', 'toDate'].forEach(id => $(id).addEventListener('input', () => refresh(true)));
    $('clearBtn').addEventListener('click', clearFilters);
    $('empty').addEventListener('click', e => {
        const b = e.target.closest('[data-empty]'); if (!b) return;
        if (b.dataset.empty === 'add') FS.openTxModal();
        else clearFilters();
    });

    $('rows').addEventListener('click', e => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const tx = FS.db.transactions().find(t => t.id === b.dataset.id);
        if (!tx) return;
        if (b.dataset.act === 'edit') FS.openTxModal(tx);
        if (b.dataset.act === 'delete') FS.deleteTxConfirm(tx.id);
    });

    $('addBtn').addEventListener('click', () => FS.openTxModal());
    $('exportBtn').addEventListener('click', () => {
        if (!filtered.length) { FS.toast('Không có dữ liệu để xuất.', 'error'); return; }
        FS.exportExcel(filtered, 'finstart-ghi-chep-' + FS.fmt.today());
        FS.toast('Đã xuất ' + filtered.length + ' giao dịch ra Excel.', 'success');
    });

    /* ---------- 3. Ghi chép hàng loạt ---------- */
    const cats = type => FS.CATEGORIES[type].map(c => `<option value="${c.id}">${c.emoji} ${c.name}</option>`).join('');
    function bulkRow() {
        const accs = FS.accountOptions().html;
        const row = document.createElement('div');
        row.className = 'bulk-row';
        row.innerHTML = `
            <select class="select" data-f="type" aria-label="Loại"><option value="chi">Chi</option><option value="thu">Thu</option></select>
            <input class="input" data-f="amount" inputmode="decimal" placeholder="50k" aria-label="Số tiền" autocomplete="off">
            <select class="select" data-f="category" aria-label="Hạng mục">${cats('chi')}</select>
            <select class="select" data-f="accountId" aria-label="Tài khoản">${accs}</select>
            <input class="input" type="date" data-f="date" value="${FS.fmt.today()}" aria-label="Ngày">
            <input class="input" data-f="note" placeholder="Ghi chú" aria-label="Ghi chú" maxlength="120">
            <button type="button" class="icon-btn danger" data-f="remove" aria-label="Xóa dòng">${FS.icon('close')}</button>`;
        $('bulkRows').appendChild(row);
    }
    // Ủy quyền sự kiện cho mọi dòng (không phải gắn lại từng dòng)
    $('bulkRows').addEventListener('change', e => {
        if (e.target.dataset.f === 'type') e.target.closest('.bulk-row').querySelector('[data-f="category"]').innerHTML = cats(e.target.value);
    });
    $('bulkRows').addEventListener('input', e => { if (e.target.dataset.f === 'amount') e.target.classList.remove('is-invalid'); });
    $('bulkRows').addEventListener('click', e => {
        const b = e.target.closest('[data-f="remove"]');
        if (b) b.closest('.bulk-row').remove();
    });
    $('bulkBtn').addEventListener('click', () => {
        $('bulkRows').innerHTML = '';
        for (let i = 0; i < 4; i++) bulkRow();
        const empty = FS.accountOptions().empty;
        $('bulkNoAcc').innerHTML = empty ? FS.noAccountHint() : '';
        $('bulkNoAcc').hidden = !empty;
        FS.openModal('bulkModal');
    });
    $('bulkAddRow').addEventListener('click', bulkRow);
    $('bulkForm').addEventListener('submit', e => {
        e.preventDefault();
        const list = [];
        let bad = 0;
        $('bulkRows').querySelectorAll('.bulk-row').forEach(r => {
            const v = f => r.querySelector('[data-f="' + f + '"]').value;
            if (!v('amount').trim()) return;
            const amount = FS.fmt.parseMoney(v('amount'));
            if (FS.amountError(amount)) { bad++; r.querySelector('[data-f="amount"]').classList.add('is-invalid'); return; }
            list.push({ type: v('type'), amount, category: v('category'), accountId: v('accountId'), date: v('date') || FS.fmt.today(), note: v('note').trim(), time: FS.fmt.now() });
        });
        if (bad) { FS.toast('Có ' + bad + ' dòng số tiền không hợp lệ (đã tô đỏ).', 'error'); return; }
        if (!list.length) { FS.toast('Chưa nhập giao dịch nào.', 'error'); return; }
        if (!FS.db.saveMany(list)) return;
        FS.closeModal('bulkModal');
        FS.toast('Đã lưu ' + list.length + ' giao dịch.', 'success');
    });

    document.addEventListener('fs:change', () => refresh(false));
    refresh(true);
})();
