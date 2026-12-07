/* =====================================================================
   TRANG: SẢN PHẨM – tính mục tiêu tiết kiệm + chọn gói + THANH TOÁN
   Mục lục:
     1. Tính mục tiêu tiết kiệm
     2. Trạng thái nút ở bảng giá
     3. Chọn gói (nâng cấp / về miễn phí / khách)
     4. Popup thanh toán: thẻ ngân hàng, ví điện tử + OTP
     5. Xử lý thanh toán → chỉ khi THÀNH CÔNG mới kích hoạt gói
   ===================================================================== */
(function () {
    'use strict';
    const FS = window.FS;
    const $ = id => document.getElementById(id);
    const params = new URLSearchParams(location.search);

    /* ---------- 1. Tính mục tiêu tiết kiệm ---------- */
    const amountEl = $('goalAmount');
    const monthsEl = $('goalMonths');
    function calc() {
        const amount = Math.max(0, FS.fmt.parseMoney(amountEl.value) || 0);
        const months = Math.min(600, Math.max(1, parseInt(monthsEl.value, 10) || 1));
        $('goalPerDay').textContent = FS.fmt.money(amount / (months * 365 / 12));
        $('goalPerMonth').textContent = '≈ ' + FS.fmt.money(amount / months) + ' / tháng';
    }
    amountEl.addEventListener('input', calc);
    monthsEl.addEventListener('input', calc);
    amountEl.addEventListener('blur', () => { const n = FS.fmt.parseMoney(amountEl.value); if (n > 0) amountEl.value = n.toLocaleString('vi-VN'); });
    $('goalForm').addEventListener('submit', e => e.preventDefault());   // nhấn Enter không tải lại trang
    calc();

    /* ---------- 2. Trạng thái nút ở bảng giá ---------- */
    const LABEL = { free: 'Dùng miễn phí', pro: 'Nâng cấp ngay', expert: 'Chọn gói Chuyên sâu' };
    const dmy = FS.fmt.day;   // dd/mm/yyyy

    function renderPlans() {
        const me = FS.auth.current();
        document.querySelectorAll('[data-plan]').forEach(btn => {
            const id = btn.dataset.plan;
            const card = btn.closest('.plan');
            card.classList.remove('is-current');
            btn.removeAttribute('aria-disabled');
            btn.textContent = LABEL[id];
            if (!me) return;                                   // chưa đăng nhập → link Đăng ký như cũ
            const current = me.plan || 'free';
            if (id === current) {
                card.classList.add('is-current');
                btn.setAttribute('aria-disabled', 'true');
                btn.textContent = 'Gói hiện tại của bạn' + (me.planExpiresAt ? ' · đến ' + dmy(me.planExpiresAt) : '');
            } else if (id === 'free') {
                btn.textContent = 'Chuyển về gói miễn phí';
            } else if (current !== 'free') {
                btn.textContent = 'Chuyển sang ' + FS.plan(id).short;
            }
        });
    }

    /* ---------- 3. Chọn gói ---------- */
    document.querySelectorAll('[data-plan]').forEach(btn => {
        btn.addEventListener('click', async e => {
            const me = FS.auth.current();
            if (!me) return;                                   // chưa đăng nhập → đi tới Đăng ký (kèm ?plan=…) như bình thường
            e.preventDefault();
            const id = btn.dataset.plan;
            if (id === (me.plan || 'free')) return;            // gói hiện tại: không làm gì

            if (me.guest) {
                if (id === 'free') return;
                if (await FS.confirm('Chế độ khách không thể mua gói vì dữ liệu không được lưu. Tạo tài khoản miễn phí rồi thanh toán để kích hoạt ' + FS.plan(id).name + '?',
                    'Tạo tài khoản', { tone: 'primary', title: 'Cần tài khoản để thanh toán' })) {
                    FS.auth.logout();
                    location.href = 'dang-nhap.html?tab=register&plan=' + id;
                }
                return;
            }
            if (id === 'free') {
                if (!(await FS.confirm('Chuyển về gói Sinh viên Khởi đầu? Tính năng của gói ' + FS.plan(me.plan).name +
                    ' sẽ dừng ngay, phí đã thanh toán không được hoàn lại.', 'Về gói miễn phí', { title: 'Hủy gói trả phí' }))) return;
                FS.auth.cancelPlan();
                renderPlans();
                FS.toast('Đã chuyển về gói Sinh viên Khởi đầu.', 'success');
                return;
            }
            openCheckout(id);
        });
    });

    /* ---------- 4. Popup thanh toán ---------- */
    const modal = $('checkoutModal');
    const form = $('payForm');
    const alertBox = $('payAlert');
    let plan = null;           // gói đang thanh toán
    let step = 'pay';
    let otp = null;            // { code, phone, expires }
    let otpTimer = null;
    let payTimer = null;

    function showStep(name) {
        step = name;
        modal.querySelectorAll('.co-step').forEach(s => { s.hidden = s.dataset.step !== name; });
        modal.querySelector('.modal-close').hidden = name === 'processing';
    }
    function showAlert(msg) { alertBox.textContent = msg; alertBox.className = 'form-alert show error'; }
    function hideAlert() { alertBox.className = 'form-alert'; alertBox.textContent = ''; }
    function setError(name, msg) {
        const el = form.querySelector('[data-for="' + name + '"]');
        if (el) el.textContent = msg || '';
        const input = form.elements[name];
        if (input) { input.classList.toggle('is-invalid', !!msg); input.setAttribute('aria-invalid', String(!!msg)); }
        return !msg;
    }
    function method() { return form.elements.method.value; }
    function setMethod(m) {
        form.querySelectorAll('.pay-panel').forEach(p => { p.hidden = p.dataset.panel !== m; });
        form.querySelectorAll('.pay-method').forEach(l => l.classList.toggle('active', l.querySelector('input').value === m));
        hideAlert();
    }

    function openCheckout(id) {
        plan = FS.plan(id);
        const me = FS.auth.current();
        // Mua lại đúng gói đang còn hạn = GIA HẠN: cộng 1 tháng tính từ ngày hết hạn hiện tại
        const renew = me && me.plan === id && me.planExpiresAt && new Date(me.planExpiresAt) > new Date();
        const end = renew ? new Date(me.planExpiresAt) : new Date();
        end.setMonth(end.getMonth() + 1);
        $('coTitle').textContent = (renew ? 'Gia hạn ' : 'Nâng cấp ') + plan.name;
        $('coPlan').textContent = plan.name;
        $('coPeriod').textContent = '1 tháng (đến ' + dmy(end) + ')';
        $('coAmount').textContent = FS.fmt.money(plan.price);
        $('payBtn').textContent = 'Thanh toán ' + FS.fmt.money(plan.price);
        form.reset();
        form.querySelectorAll('.field-error').forEach(el => { el.textContent = ''; });
        form.querySelectorAll('.is-invalid').forEach(el => el.classList.remove('is-invalid'));
        $('cardBrand').textContent = '';
        resetOtp();
        setMethod('card');
        showStep('pay');
        FS.openModal('checkoutModal');
    }

    // Đóng popup khi chưa thanh toán xong → báo rõ là gói CHƯA được kích hoạt
    modal.addEventListener('fs:modal-close', () => {
        if (step === 'pay' && plan) FS.toast('Bạn chưa hoàn tất thanh toán – gói hiện tại được giữ nguyên.', 'error');
        resetOtp();
    });

    form.addEventListener('change', e => { if (e.target.name === 'method') setMethod(e.target.value); });
    form.addEventListener('input', e => {
        const t = e.target;
        if (t.classList.contains('is-invalid')) setError(t.name, '');
        if (t.name === 'cardNumber') {                       // tự nhóm 4 số: 4111 1111 1111 1111
            const digits = t.value.replace(/\D/g, '').slice(0, 19);
            t.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
            $('cardBrand').textContent = brand(digits);
        }
        if (t.name === 'cardExp') {                          // tự thêm dấu "/" : 0828 → 08/28
            let v = t.value.replace(/\D/g, '').slice(0, 4);
            if (v.length >= 3) v = v.slice(0, 2) + '/' + v.slice(2);
            t.value = v;
        }
        if (t.name === 'cardCvv' || t.name === 'walletOtp') t.value = t.value.replace(/\D/g, '');
        if (t.name === 'cardName') t.value = t.value.toUpperCase();
    });

    /* --- Kiểm tra thẻ --- */
    function brand(d) {
        if (/^4/.test(d)) return 'Visa';
        if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard';
        if (/^9704/.test(d)) return 'ATM nội địa (Napas)';
        if (/^3[47]/.test(d)) return 'Amex';
        if (/^35/.test(d)) return 'JCB';
        return '';
    }
    function luhn(d) {
        let sum = 0, dbl = false;
        for (let i = d.length - 1; i >= 0; i--) {
            let x = Number(d[i]);
            if (dbl) { x *= 2; if (x > 9) x -= 9; }
            sum += x; dbl = !dbl;
        }
        return sum % 10 === 0;
    }
    function validateCard() {
        const f = form.elements;
        const num = f.cardNumber.value.replace(/\D/g, '');
        let ok = setError('cardNumber', num.length < 13 || num.length > 19 ? 'Số thẻ gồm 13–19 chữ số.' : !luhn(num) ? 'Số thẻ không hợp lệ – vui lòng kiểm tra lại.' : '');
        ok = setError('cardName', f.cardName.value.trim().length < 2 ? 'Nhập tên chủ thẻ như in trên thẻ.' : '') && ok;
        const m = f.cardExp.value.match(/^(\d{2})\/(\d{2})$/);
        let expErr = '';
        if (!m || +m[1] < 1 || +m[1] > 12) expErr = 'Nhập hạn thẻ dạng MM/YY.';
        else {
            const end = new Date(2000 + Number(m[2]), Number(m[1]), 0, 23, 59, 59);   // ngày cuối của tháng hết hạn
            const now = new Date();
            if (end < now) expErr = 'Thẻ đã hết hạn.';
            else if (end.getFullYear() > now.getFullYear() + 20) expErr = 'Hạn thẻ không hợp lệ.';
        }
        ok = setError('cardExp', expErr) && ok;
        ok = setError('cardCvv', /^\d{3}$/.test(f.cardCvv.value) ? '' : 'CVV gồm 3 chữ số.') && ok;
        return ok ? { num, detail: 'Thẻ ' + (brand(num) || 'ngân hàng') + ' •••• ' + num.slice(-4) } : null;
    }

    /* --- Ví điện tử + OTP --- */
    const PHONE_RE = /^0(3|5|7|8|9)\d{8}$/;
    const cleanPhone = () => form.elements.walletPhone.value.replace(/[\s.-]/g, '');
    function resetOtp() {
        otp = null;
        clearInterval(otpTimer);
        $('otpGroup').hidden = true;
        $('sendOtpBtn').disabled = false;
        $('sendOtpBtn').textContent = 'Gửi mã OTP';
    }
    $('sendOtpBtn').addEventListener('click', () => {
        const phone = cleanPhone();
        if (!setError('walletPhone', PHONE_RE.test(phone) ? '' : 'Số điện thoại di động đã nhập không hợp lệ (10 số, bắt đầu bằng 03/05/07/08/09).')) return;
        otp = { code: String(Math.floor(100000 + Math.random() * 900000)), phone, expires: Date.now() + 2 * 60 * 1000 };
        $('otpGroup').hidden = false;
        // Bản demo không gửi SMS thật → hiển thị mã ngay trên màn hình
        $('otpHint').textContent = 'Đã gửi mã tới ' + phone.slice(0, 3) + '•••' + phone.slice(-3) + ', hiệu lực 2 phút. (Thử nghiệm – mã của bạn: ' + otp.code + ')';
        form.elements.walletOtp.value = '';
        form.elements.walletOtp.focus();
        let wait = 30;
        const btn = $('sendOtpBtn');
        btn.disabled = true;
        btn.textContent = 'Gửi lại (' + wait + 's)';
        clearInterval(otpTimer);
        otpTimer = setInterval(() => {
            wait -= 1;
            if (wait > 0) { btn.textContent = 'Gửi lại (' + wait + 's)'; return; }
            clearInterval(otpTimer);
            btn.disabled = false;
            btn.textContent = 'Gửi lại mã';
        }, 1000);
    });
    function validateWallet() {
        const phone = cleanPhone();
        if (!setError('walletPhone', PHONE_RE.test(phone) ? '' : 'Số điện thoại di động không hợp lệ.')) return null;
        if (!otp || otp.phone !== phone) { setError('walletPhone', 'Nhấn "Gửi mã OTP" để nhận mã xác thực.'); return null; }
        const code = form.elements.walletOtp.value.trim();
        if (Date.now() > otp.expires) { setError('walletOtp', 'Mã OTP đã hết hạn – hãy gửi lại mã mới.'); return null; }
        if (!setError('walletOtp', code === otp.code ? '' : 'Mã OTP không đúng.')) return null;
        return { detail: 'Ví điện tử •••' + phone.slice(-3) };
    }

    /* ---------- 5. Xử lý thanh toán ---------- */
    form.addEventListener('submit', e => {
        e.preventDefault();
        hideAlert();
        const m = method();
        const info = m === 'card' ? validateCard() : validateWallet();
        if (!info) {
            const bad = form.querySelector('.pay-panel:not([hidden]) .is-invalid');
            if (bad) bad.focus();
            return;
        }
        // Mô phỏng cổng thanh toán: khóa popup trong lúc xử lý
        showStep('processing');
        modal.dataset.locked = '1';
        clearTimeout(payTimer);
        payTimer = setTimeout(() => {
            delete modal.dataset.locked;
            if (m === 'card' && info.num === '4000000000000002') {
                showStep('pay');
                showAlert('Giao dịch bị ngân hàng phát hành từ chối (thẻ thử từ chối). Gói của bạn chưa thay đổi – hãy thử thẻ khác.');
                return;
            }
            try {
                const rec = FS.auth.purchasePlan(plan.id, { status: 'success', method: m === 'card' ? 'Thẻ ngân hàng' : 'Ví điện tử', detail: info.detail });
                showReceipt(rec);
                resetOtp();
                renderPlans();
            } catch (err) {
                showStep('pay');
                showAlert(err.message);
            }
        }, 1600);
    });

    function showReceipt(rec) {
        const me = FS.auth.current();
        $('coDoneText').textContent = 'Gói ' + plan.name + ' đã được kích hoạt cho tài khoản ' + me.email + '.';
        const rows = [
            ['Mã giao dịch', rec.id],
            ['Gói dịch vụ', plan.name],
            ['Số tiền', FS.fmt.money(rec.amount)],
            ['Phương thức', rec.detail],
            ['Thời gian', FS.fmt.dateTime(rec.paidAt)],
            ['Hiệu lực đến', dmy(me.planExpiresAt)]
        ];
        $('coReceipt').innerHTML = rows.map(r => '<div><dt>' + r[0] + '</dt><dd>' + FS.escape(r[1]) + '</dd></div>').join('');
        showStep('done');
        modal.querySelector('[data-step="done"] .btn-primary').focus();
        FS.toast('Thanh toán thành công – đã kích hoạt ' + plan.name + '!', 'success');
    }

    renderPlans();
    // Đến từ Đăng nhập / Đăng ký (hoặc nút "Gia hạn" trong Cài đặt) với ?checkout=pro|expert
    // → mở ngay bước thanh toán. Khách được hướng dẫn tạo tài khoản trước.
    const want = params.get('checkout');
    if (want === 'pro' || want === 'expert') {
        history.replaceState(null, '', location.pathname + '#bang-gia');   // F5 không tự mở lại
        const me = FS.auth.current();
        if (me && !me.guest) setTimeout(() => openCheckout(want), 250);
    }
})();
