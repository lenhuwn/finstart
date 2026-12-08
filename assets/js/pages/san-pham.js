/* =====================================================================
   TRANG: SẢN PHẨM – tính mục tiêu tiết kiệm + nâng cấp & thanh toán gói
   ===================================================================== */
(function () {
    'use strict';
    const FS = window.FS;

    /* ---------- 1. Tính mục tiêu tiết kiệm ---------- */
    const amountEl = document.getElementById('goalAmount');
    const monthsEl = document.getElementById('goalMonths');
    function calc() {
        if (!amountEl || !monthsEl) return;
        const amount = FS.fmt.parseMoney(amountEl.value) || 0;
        const months = Math.max(1, parseInt(monthsEl.value, 10) || 1);
        const perMonth = amount / months;
        const perDay = amount / (months * 365 / 12);
        document.getElementById('goalPerDay').textContent = FS.fmt.money(perDay);
        document.getElementById('goalPerMonth').textContent = '≈ ' + FS.fmt.money(perMonth) + ' / tháng';
    }
    if (amountEl && monthsEl) {
        amountEl.addEventListener('input', calc);
        monthsEl.addEventListener('input', calc);
        amountEl.addEventListener('blur', () => {
            const n = FS.fmt.parseMoney(amountEl.value);
            if (n > 0) amountEl.value = n.toLocaleString('vi-VN');
        });
        calc();
    }

    /* ---------- 2. Cấu hình 3 gói dịch vụ ---------- */
    const PLAN_INFO = {
        free:   { name: 'Sinh viên Khởi đầu', price: 0,     priceText: '0 ₫',             period: 'Vĩnh viễn', defaultBtn: 'Dùng miễn phí' },
        pro:    { name: 'FinStart PRO',       price: 23200, priceText: '23.200 ₫ / tháng', period: '01 tháng',  defaultBtn: 'Nâng cấp ngay' },
        expert: { name: 'Gói Chuyên sâu',     price: 79200, priceText: '79.200 ₫ / tháng', period: '01 tháng',  defaultBtn: 'Chọn gói Chuyên sâu' }
    };

    function syncPlanButtons() {
        const me = FS.auth.current();
        const activePlan = (me && me.plan) || 'free';
        document.querySelectorAll('[data-plan]').forEach(btn => {
            const p = btn.dataset.plan;
            const card = btn.closest('.plan');
            if (me && p === activePlan) {
                if (card) card.classList.add('is-current');
                btn.textContent = 'Gói hiện tại của bạn';
                btn.setAttribute('aria-disabled', 'true');
            } else {
                if (card) card.classList.remove('is-current');
                btn.textContent = (PLAN_INFO[p] && PLAN_INFO[p].defaultBtn) || 'Chọn gói';
                btn.removeAttribute('aria-disabled');
            }
        });
    }
    syncPlanButtons();

    /* ---------- 3. Điều khiển popup thanh toán #checkoutModal ---------- */
    const modal = document.getElementById('checkoutModal');
    const payForm = document.getElementById('payForm');
    const payAlert = document.getElementById('payAlert');
    const cardNumberEl = document.getElementById('cardNumber');
    const cardBrandEl = document.getElementById('cardBrand');
    const cardNameEl = document.getElementById('cardName');
    const cardExpEl = document.getElementById('cardExp');
    const cardCvvEl = document.getElementById('cardCvv');
    const walletPhoneEl = document.getElementById('walletPhone');
    const sendOtpBtn = document.getElementById('sendOtpBtn');
    const otpGroup = document.getElementById('otpGroup');
    const walletOtpEl = document.getElementById('walletOtp');
    const otpHintEl = document.getElementById('otpHint');

    let chosenPlan = null;
    let generatedOtp = '';
    let isProcessing = false;

    function showStep(stepName) {
        modal.querySelectorAll('.co-step').forEach(sec => {
            sec.hidden = sec.dataset.step !== stepName;
        });
    }

    function clearErrors() {
        if (payAlert) payAlert.textContent = '';
        modal.querySelectorAll('.field-error').forEach(el => { el.textContent = ''; });
    }

    function setFieldError(field, msg) {
        const el = modal.querySelector(`.field-error[data-for="${field}"]`);
        if (el) el.textContent = msg;
    }

    function openCheckout(planId) {
        const info = PLAN_INFO[planId];
        if (!info || !modal) return;
        chosenPlan = planId;
        generatedOtp = '';
        isProcessing = false;

        document.getElementById('coTitle').textContent = 'Nâng cấp ' + info.name;
        document.getElementById('coPlan').textContent = info.name;
        document.getElementById('coPeriod').textContent = info.period;
        document.getElementById('coAmount').textContent = info.priceText;

        payForm.reset();
        clearErrors();
        if (cardBrandEl) cardBrandEl.textContent = '';
        if (otpGroup) otpGroup.hidden = true;
        if (otpHintEl) otpHintEl.textContent = '';
        switchMethod('card');
        showStep('pay');

        modal.hidden = false;
        document.body.style.overflow = 'hidden';
    }

    function closeCheckout() {
        if (isProcessing || !modal) return;
        modal.hidden = true;
        document.body.style.overflow = '';
    }

    modal.querySelectorAll('[data-close]').forEach(btn => {
        btn.addEventListener('click', closeCheckout);
    });
    modal.addEventListener('click', e => {
        if (e.target === modal) closeCheckout();
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !modal.hidden) closeCheckout();
    });

    /* ---------- 4. Chuyển phương thức & định dạng input ---------- */
    function switchMethod(method) {
        modal.querySelectorAll('.pay-panel').forEach(panel => {
            panel.hidden = panel.dataset.panel !== method;
        });
        clearErrors();
    }

    payForm.querySelectorAll('input[name="method"]').forEach(radio => {
        radio.addEventListener('change', () => switchMethod(radio.value));
    });

    cardNumberEl.addEventListener('input', () => {
        const digits = cardNumberEl.value.replace(/\D/g, '').slice(0, 19);
        cardNumberEl.value = digits.replace(/(.{4})/g, '$1 ').trim();
        if (cardBrandEl) {
            if (digits.startsWith('4')) cardBrandEl.textContent = 'VISA';
            else if (/^5[1-5]/.test(digits)) cardBrandEl.textContent = 'Mastercard';
            else if (digits.startsWith('9704')) cardBrandEl.textContent = 'NAPAS';
            else cardBrandEl.textContent = '';
        }
    });

    cardExpEl.addEventListener('input', () => {
        const digits = cardExpEl.value.replace(/\D/g, '').slice(0, 4);
        cardExpEl.value = digits.length > 2 ? digits.slice(0, 2) + '/' + digits.slice(2) : digits;
    });

    cardCvvEl.addEventListener('input', () => {
        cardCvvEl.value = cardCvvEl.value.replace(/\D/g, '').slice(0, 3);
    });

    walletPhoneEl.addEventListener('input', () => {
        walletPhoneEl.value = walletPhoneEl.value.replace(/\D/g, '').slice(0, 10);
    });

    walletOtpEl.addEventListener('input', () => {
        walletOtpEl.value = walletOtpEl.value.replace(/\D/g, '').slice(0, 6);
    });

    sendOtpBtn.addEventListener('click', () => {
        clearErrors();
        const phone = walletPhoneEl.value.replace(/\D/g, '');
        if (!/^0\d{9}$/.test(phone)) {
            setFieldError('walletPhone', 'Nhập số điện thoại hợp lệ gồm 10 chữ số.');
            walletPhoneEl.focus();
            return;
        }
        generatedOtp = String(Math.floor(100000 + Math.random() * 900000));
        otpGroup.hidden = false;
        otpHintEl.textContent = 'Mã OTP thử nghiệm của bạn là: ' + generatedOtp;
        walletOtpEl.value = '';
        walletOtpEl.focus();
    });

    /* ---------- 5. Xác thực & kích hoạt gói sau thanh toán ---------- */
    function validatePayment(method) {
        clearErrors();
        let ok = true;

        if (method === 'card') {
            const digits = cardNumberEl.value.replace(/\D/g, '');
            if (digits === '4000000000000002') {
                payAlert.textContent = 'Giao dịch bị từ chối bởi ngân hàng phát hành. Vui lòng thử thẻ khác.';
                return false;
            }
            if (digits.length < 13 || digits.length > 19) {
                setFieldError('cardNumber', 'Số thẻ không hợp lệ (13–19 chữ số).');
                ok = false;
            }
            if (cardNameEl.value.trim().length < 2) {
                setFieldError('cardName', 'Vui lòng nhập tên in trên thẻ.');
                ok = false;
            }
            const expMatch = cardExpEl.value.match(/^(\d{2})\/(\d{2})$/);
            if (!expMatch) {
                setFieldError('cardExp', 'Nhập đúng định dạng MM/YY.');
                ok = false;
            } else {
                const mm = parseInt(expMatch[1], 10);
                const yy = 2000 + parseInt(expMatch[2], 10);
                const now = new Date();
                if (mm < 1 || mm > 12 || yy < now.getFullYear() || (yy === now.getFullYear() && mm < now.getMonth() + 1)) {
                    setFieldError('cardExp', 'Thẻ đã hết hạn sử dụng.');
                    ok = false;
                }
            }
            if (!/^\d{3}$/.test(cardCvvEl.value)) {
                setFieldError('cardCvv', 'Nhập đủ 3 số CVV.');
                ok = false;
            }
        } else {
            const phone = walletPhoneEl.value.replace(/\D/g, '');
            if (!/^0\d{9}$/.test(phone)) {
                setFieldError('walletPhone', 'Số điện thoại ví phải gồm 10 chữ số.');
                ok = false;
            } else if (!generatedOtp) {
                setFieldError('walletOtp', 'Vui lòng bấm "Gửi mã OTP" trước.');
                ok = false;
            } else if (walletOtpEl.value.trim() !== generatedOtp) {
                setFieldError('walletOtp', 'Mã OTP không chính xác.');
                ok = false;
            }
        }
        return ok;
    }

    payForm.addEventListener('submit', e => {
        e.preventDefault();
        if (isProcessing || !chosenPlan) return;

        const method = (payForm.querySelector('input[name="method"]:checked') || {}).value || 'card';
        if (!validatePayment(method)) return;

        isProcessing = true;
        showStep('processing');

        setTimeout(() => {
            const info = PLAN_INFO[chosenPlan];
            const txCode = 'FS' + Date.now().toString().slice(-8);
            const methodLabel = method === 'card'
                ? 'Thẻ •••• ' + cardNumberEl.value.replace(/\D/g, '').slice(-4)
                : 'Ví điện tử (' + walletPhoneEl.value + ')';

            // 1. Cập nhật gói vào hồ sơ tài khoản đang đăng nhập
            FS.auth.updateProfile({ plan: chosenPlan });

            // 2. Lưu biên lai vào dữ liệu người dùng để trang Cài đặt hiển thị lịch sử
            if (FS.db && FS.db.load) {
                const d = FS.db.load();
                d.payments = Array.isArray(d.payments) ? d.payments : [];
                d.payments.unshift({
                    id: txCode,
                    plan: chosenPlan,
                    planName: info.name,
                    amount: info.price,
                    method: methodLabel,
                    date: FS.fmt.today(),
                    time: FS.fmt.now()
                });
                FS.db.save(d);
            }

            syncPlanButtons();
            isProcessing = false;

            document.getElementById('coDoneText').textContent =
                'Tài khoản của bạn đã được nâng cấp lên ' + info.name + '.';
            document.getElementById('coReceipt').innerHTML = `
                <div><dt>Mã giao dịch</dt><dd>${txCode}</dd></div>
                <div><dt>Gói dịch vụ</dt><dd>${info.name}</dd></div>
                <div><dt>Số tiền</dt><dd>${info.priceText}</dd></div>
                <div><dt>Phương thức</dt><dd>${methodLabel}</dd></div>
            `;
            showStep('done');
        }, 1100);
    });

    /* ---------- 6. Bắt sự kiện bấm 3 nút chọn gói ---------- */
    document.querySelectorAll('[data-plan]').forEach(btn => {
        btn.addEventListener('click', e => {
            const plan = btn.dataset.plan;
            const me = FS.auth.current();

            // Chưa đăng nhập: lưu gói đã chọn vào sessionStorage và đi tới trang đăng ký
            if (!me) {
                try { window.sessionStorage.setItem('fs_pending_plan', plan); } catch (err) {}
                return;
            }

            e.preventDefault();
            const currentPlan = me.plan || 'free';
            if (plan === currentPlan) return;

            if (plan === 'free') {
                FS.auth.updateProfile({ plan: 'free' });
                syncPlanButtons();
                if (FS.toast) FS.toast('Đã chuyển về gói Sinh viên Khởi đầu.', 'success');
                return;
            }

            openCheckout(plan);
        });
    });
})();
