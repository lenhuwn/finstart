/* =====================================================================
   FINSTART – TX-FORM.JS
   Popup THÊM / SỬA giao dịch dùng chung cho mọi trang trong bảng điều khiển.
   Gọi: FS.openTxModal()            → thêm mới
        FS.openTxModal(giaoDich)    → sửa
        FS.openTxModal({type:'thu'})→ thêm mới, chọn sẵn loại
   Kèm FS.accountOptions(): danh sách ví cho mọi ô "Tài khoản / ví".
   ===================================================================== */
(function () {
    'use strict';
    const FS = window.FS;
    if (!FS || !FS.auth.current()) return;

    /* Danh sách ví cho ô chọn. Người dùng mới chưa có ví nào → hiện lựa chọn
       "Ví tiền mặt (tạo mới khi lưu)" để ghi chép được ngay, không phải điền sẵn dữ liệu. */
    FS.accountOptions = function (selected) {
        const accs = FS.db.activeAccounts(selected);
        if (!accs.length) {
            return { empty: true, html: '<option value="' + FS.NEW_CASH + '">💵 Ví tiền mặt (tạo mới)</option>' };
        }
        return {
            empty: false,
            html: accs.map(a => '<option value="' + FS.escape(a.id) + '"' + (a.id === selected ? ' selected' : '') + '>' + FS.escape(a.name) + '</option>').join('')
        };
    };
    FS.noAccountHint = function () {
        return 'Bạn chưa có ví nào – FinStart sẽ tạo <b>Ví tiền mặt</b> (số dư 0 đ) khi lưu. ' +
            '<a href="' + FS.PATHS.accounts + '#them">Thêm ngân hàng / ví điện tử</a>';
    };

    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.id = 'txModal';
    wrap.hidden = true;
    wrap.innerHTML = `
      <form class="modal" id="txForm" role="dialog" aria-modal="true" aria-labelledby="txTitle" novalidate>
        <button type="button" class="icon-btn modal-close" data-close aria-label="Đóng">${FS.icon('close')}</button>
        <h2 id="txTitle">Thêm ghi chép</h2>
        <p>Ghi lại khoản thu hoặc chi của bạn. Có thể gõ nhanh: 50k, 1.5tr, 1tr5.</p>
        <input type="hidden" name="txId">
        <div class="segmented" role="radiogroup" aria-label="Loại giao dịch">
          <button type="button" data-value="chi" class="active" role="radio" aria-checked="true">Khoản chi</button>
          <button type="button" data-value="thu" role="radio" aria-checked="false">Khoản thu</button>
        </div>
        <div class="form-group mt-16">
          <label for="txAmount">Số tiền giao dịch</label>
          <input class="input" id="txAmount" name="amount" inputmode="decimal" placeholder="Ví dụ: 50.000" autocomplete="off" required aria-describedby="txAmountErr">
          <span class="field-error" id="txAmountErr" data-for="amount" aria-live="polite"></span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="txCategory">Hạng mục</label>
            <select class="select" id="txCategory" name="category"></select>
          </div>
          <div class="form-group">
            <label for="txAccount">Tài khoản / ví</label>
            <select class="select" id="txAccount" name="accountId"></select>
          </div>
        </div>
        <p class="hint inline-hint" id="txNoAcc" hidden></p>
        <div class="form-row">
          <div class="form-group">
            <label for="txDate">Ngày thực hiện</label>
            <input class="input" type="date" id="txDate" name="date" required>
          </div>
          <div class="form-group">
            <label for="txTime">Giờ</label>
            <input class="input" type="time" id="txTime" name="time">
          </div>
        </div>
        <div class="form-group mt-16">
          <label for="txNote">Nội dung ghi chú</label>
          <input class="input" id="txNote" name="note" maxlength="120" placeholder="Ví dụ: Phở bò sinh viên">
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" data-close>Hủy</button>
          <button type="submit" class="btn btn-primary">Lưu giao dịch</button>
        </div>
      </form>`;
    document.body.appendChild(wrap);

    const form = wrap.querySelector('#txForm');
    const seg = wrap.querySelector('.segmented');
    const amountErr = form.querySelector('[data-for="amount"]');
    const noAcc = form.querySelector('#txNoAcc');
    let type = 'chi';

    function fillCategories(selected) {
        form.category.innerHTML = FS.CATEGORIES[type].map(c =>
            `<option value="${c.id}"${c.id === selected ? ' selected' : ''}>${c.emoji} ${c.name}</option>`).join('');
    }
    function fillAccounts(selected) {
        const o = FS.accountOptions(selected);
        form.accountId.innerHTML = o.html;
        noAcc.innerHTML = o.empty ? FS.noAccountHint() : '';
        noAcc.hidden = !o.empty;
    }
    function setType(t, category) {
        type = t === 'thu' ? 'thu' : 'chi';
        seg.querySelectorAll('button').forEach(b => {
            const on = b.dataset.value === type;
            b.classList.toggle('active', on);
            b.setAttribute('aria-checked', String(on));
        });
        fillCategories(category);
    }
    function showAmountError(msg) {
        amountErr.textContent = msg || '';
        form.amount.classList.toggle('is-invalid', !!msg);
        form.amount.setAttribute('aria-invalid', String(!!msg));
    }
    seg.addEventListener('click', e => { const b = e.target.closest('button'); if (b) setType(b.dataset.value); });

    FS.openTxModal = function (tx) {
        tx = tx || {};
        const editing = !!tx.id;
        if (tx.type === 'chuyen') { FS.toast('Giao dịch chuyển khoản được quản lý trong trang Tài khoản (có thể xóa rồi chuyển lại).', 'error'); return; }
        wrap.querySelector('#txTitle').textContent = editing ? 'Sửa ghi chép' : 'Thêm ghi chép';
        form.reset();
        form.txId.value = tx.id || '';
        setType(tx.type || 'chi', tx.category);
        fillAccounts(tx.accountId);
        form.amount.value = tx.amount ? Number(tx.amount).toLocaleString('vi-VN') : '';
        form.date.value = tx.date || FS.fmt.today();
        form.time.value = tx.time || FS.fmt.now();
        form.note.value = tx.note || '';
        showAmountError('');
        FS.openModal('txModal');
    };

    // Tự thêm dấu chấm phân cách hàng nghìn khi rời ô số tiền
    form.amount.addEventListener('blur', () => {
        const n = FS.fmt.parseMoney(form.amount.value);
        if (!FS.amountError(n)) form.amount.value = n.toLocaleString('vi-VN');
    });
    form.amount.addEventListener('input', () => { if (amountErr.textContent) showAmountError(''); });

    form.addEventListener('submit', e => {
        e.preventDefault();
        const amount = FS.fmt.parseMoney(form.amount.value);
        const err = FS.amountError(amount);
        if (err) { showAmountError(err); form.amount.focus(); return; }
        if (!form.date.value) { FS.toast('Vui lòng chọn ngày thực hiện.', 'error'); form.date.focus(); return; }
        const editing = !!form.txId.value;
        const newWallet = form.accountId.value === FS.NEW_CASH;
        const ok = FS.db.saveTx({
            id: form.txId.value || undefined,
            type,
            amount,
            category: form.category.value,
            accountId: form.accountId.value,
            date: form.date.value,
            time: form.time.value || FS.fmt.now(),
            note: form.note.value.trim()
        });
        if (!ok) return;
        FS.closeModal('txModal');
        FS.toast(editing ? 'Đã cập nhật giao dịch.' : 'Đã thêm giao dịch mới' + (newWallet ? ' và tạo "Ví tiền mặt".' : '.'), 'success');
    });

    // Mở sẵn popup khi URL có #them (ví dụ từ nút "Thêm ghi chép mới" ở trang khác)
    // Trang Tài khoản dùng #them cho popup "Thêm tài khoản" nên bỏ qua ở đó.
    if (location.hash === '#them' && document.body.dataset.page !== 'accounts') {
        setTimeout(() => FS.openTxModal(), 50);
        history.replaceState(null, '', location.pathname + location.search);   // F5 không tự mở lại popup
    }

    // Xóa giao dịch dùng chung
    FS.deleteTxConfirm = async function (id) {
        if (await FS.confirm('Bạn chắc chắn muốn xóa giao dịch này? Thao tác không thể hoàn tác.', 'Xóa')) {
            FS.db.deleteTx(id);
            FS.toast('Đã xóa giao dịch.', 'success');
        }
    };
})();
