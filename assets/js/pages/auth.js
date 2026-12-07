/* =====================================================================
   TRANG: ĐĂNG NHẬP / ĐĂNG KÝ (dang-nhap.html) + QUÊN MẬT KHẨU
   Mục lục:
     1. Chuẩn bị (trang đích sau đăng nhập)
     2. Tiện ích form
     3. Chế độ khách
     4. Tab Đăng nhập / Đăng ký
     5. Đăng nhập
     6. Đăng ký
     7. Quên mật khẩu
   ===================================================================== */
(function () {
    'use strict';
    const FS = window.FS;
    const params = new URLSearchParams(location.search);
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const MIN_PASS = 6;

    /* ========== 1. CHUẨN BỊ ========== */
    // Chỉ cho phép chuyển tới các trang trong thư mục app/ (chống chuyển hướng tới trang lạ)
    const APP_PAGES = ['tong-quan.html', 'tai-khoan.html', 'ghi-chep.html', 'lich-su.html', 'cai-dat.html'];
    const [nextFile, nextHash] = String(params.get('next') || '').split('#');
    const safeHash = /^[\w-]{1,30}$/.test(nextHash || '') ? '#' + nextHash : '';
    // Đi từ nút "Nâng cấp" ở bảng giá → sau khi đăng nhập/đăng ký phải qua bước THANH TOÁN (không tự đổi gói)
    const plan = ['pro', 'expert'].includes(params.get('plan')) ? params.get('plan') : null;
    const afterLogin = plan
        ? 'san-pham.html?checkout=' + plan + '#bang-gia'
        : 'app/' + (APP_PAGES.includes(nextFile) ? nextFile + safeHash : 'tong-quan.html');
    const go = () => location.replace(afterLogin);

    FS.ensureDemo();   // tạo sẵn tài khoản mẫu

    // Đã đăng nhập (kể cả khách) → vào thẳng bảng điều khiển
    if (FS.auth.current() && document.body.dataset.page !== 'forgot') { go(); return; }

    /* ========== 2. TIỆN ÍCH FORM ========== */
    const alertBox = document.getElementById('formAlert');
    function showAlert(msg, type) { alertBox.textContent = msg; alertBox.className = 'form-alert show ' + (type || 'error'); }
    function hideAlert() { alertBox.className = 'form-alert'; alertBox.textContent = ''; }
    function setError(form, name, msg) {
        const el = form.querySelector('[data-for="' + name + '"]');
        if (el) el.textContent = msg || '';
        const input = form.elements[name];
        if (input && input.classList) {
            input.classList.toggle('is-invalid', !!msg);
            input.setAttribute('aria-invalid', String(!!msg));
        }
        return !msg;
    }
    function focusFirstError(form) {
        const bad = form.querySelector('.is-invalid');
        if (bad) bad.focus();
    }
    function busy(form, on, label) {
        const btn = form.querySelector('[type=submit]');
        btn.disabled = on;
        if (on) { btn.dataset.text = btn.textContent; btn.textContent = label || 'Đang xử lý...'; }
        else if (btn.dataset.text) btn.textContent = btn.dataset.text;
    }
    // Xóa lỗi của ô khi người dùng sửa lại
    document.addEventListener('input', e => {
        const f = e.target.form;
        if (f && e.target.name && e.target.classList.contains('is-invalid')) setError(f, e.target.name, '');
    });

    /* ========== 3. CHẾ ĐỘ KHÁCH ========== */
    const guestBtn = document.getElementById('guestBtn');
    if (guestBtn) {
        guestBtn.addEventListener('click', () => {
            FS.auth.startGuest();
            // Khách không mua được gói → luôn vào bảng điều khiển
            location.replace('app/' + (APP_PAGES.includes(nextFile) ? nextFile + safeHash : 'tong-quan.html'));
        });
    }

    /* ========== 4. TAB ========== */
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    function setTab(tab) {
        document.querySelectorAll('.auth-tabs [data-tab]').forEach(b => {
            const on = b.dataset.tab === tab;
            b.classList.toggle('active', on);
            b.setAttribute('aria-selected', String(on));
            b.tabIndex = on ? 0 : -1;
        });
        loginForm.hidden = tab !== 'login';
        registerForm.hidden = tab !== 'register';
        document.getElementById('authTitle').textContent = tab === 'login' ? 'Chào mừng trở lại' : 'Tạo tài khoản';
        document.getElementById('authLead').textContent = tab === 'login'
            ? 'Đăng nhập để vào bảng điều khiển tài chính của bạn.'
            : 'Miễn phí, chưa đầy 1 phút. Dữ liệu được lưu lại cho lần sau.';
        document.title = (tab === 'login' ? 'Đăng nhập' : 'Đăng ký') + ' | FinStart';
        hideAlert();
    }
    if (loginForm && registerForm) {
        const tabs = document.querySelector('.auth-tabs');
        tabs.addEventListener('click', e => {
            const b = e.target.closest('[data-tab]');
            if (b) setTab(b.dataset.tab);
        });
        // Phím mũi tên trái/phải chuyển tab (chuẩn ARIA tablist)
        tabs.addEventListener('keydown', e => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            const next = loginForm.hidden ? 'login' : 'register';
            setTab(next);
            tabs.querySelector('[data-tab="' + next + '"]').focus();
        });
        setTab(params.get('tab') === 'register' ? 'register' : 'login');
        if (params.get('bye')) showAlert('Bạn đã đăng xuất. Hẹn gặp lại!', 'success');

        if (plan) {
            const p = FS.plan(plan);
            const note = document.getElementById('planNote');
            note.hidden = false;
            note.textContent = 'Bạn đang chọn gói ' + p.name + ' – ' + FS.fmt.money(p.price) + '/tháng. ' +
                'Hãy đăng nhập hoặc tạo tài khoản, sau đó thanh toán để kích hoạt gói.';
        }
    }

    /* ========== 5. ĐĂNG NHẬP ========== */
    async function doLogin(email, password, remember) {
        busy(loginForm, true, 'Đang đăng nhập...');
        try {
            await FS.ensureDemo();
            await FS.auth.login(email, password, remember);
            go();
        } catch (err) {
            showAlert(err.message);
            busy(loginForm, false);
        }
    }
    if (loginForm) {
        loginForm.addEventListener('submit', e => {
            e.preventDefault();
            hideAlert();
            const f = loginForm.elements;
            let ok = setError(loginForm, 'email', EMAIL_RE.test(f.email.value.trim()) ? '' : 'Email không hợp lệ.');
            ok = setError(loginForm, 'password', f.password.value ? '' : 'Vui lòng nhập mật khẩu.') && ok;
            if (ok) doLogin(f.email.value, f.password.value, f.remember.checked);
            else focusFirstError(loginForm);
        });
        document.getElementById('demoBtn').addEventListener('click', () => {
            loginForm.elements.email.value = FS.DEMO.email;
            loginForm.elements.password.value = FS.DEMO.password;
            doLogin(FS.DEMO.email, FS.DEMO.password, loginForm.elements.remember.checked);
        });
    }

    /* ========== 6. ĐĂNG KÝ ========== */
    if (registerForm) {
        registerForm.addEventListener('submit', async e => {
            e.preventDefault();
            hideAlert();
            const f = registerForm.elements;
            const name = f.name.value.trim();
            const email = f.email.value.trim();
            let ok = setError(registerForm, 'name', name.length >= 2 ? '' : 'Vui lòng nhập họ tên (ít nhất 2 ký tự).');
            ok = setError(registerForm, 'email', EMAIL_RE.test(email) ? '' : 'Email không hợp lệ.') && ok;
            ok = setError(registerForm, 'password', f.password.value.length >= MIN_PASS ? '' : 'Mật khẩu cần ít nhất ' + MIN_PASS + ' ký tự.') && ok;
            ok = setError(registerForm, 'password2', f.password2.value === f.password.value ? '' : 'Mật khẩu nhập lại không khớp.') && ok;
            if (!ok) { focusFirstError(registerForm); return; }
            busy(registerForm, true, 'Đang tạo tài khoản...');
            try {
                // Tài khoản mới bắt đầu TRỐNG (không chèn dữ liệu mẫu) và luôn ở gói miễn phí.
                // Nếu đi từ nút "Nâng cấp" → chuyển sang bước thanh toán, chỉ kích hoạt gói khi thanh toán xong.
                await FS.auth.register({ name, email, password: f.password.value, sampleData: false });
                go();
            } catch (err) {
                showAlert(err.message);
                busy(registerForm, false);
            }
        });
    }

    /* ========== 7. QUÊN MẬT KHẨU ========== */
    const forgotForm = document.getElementById('forgotForm');
    if (forgotForm) {
        forgotForm.addEventListener('submit', async e => {
            e.preventDefault();
            hideAlert();
            const f = forgotForm.elements;
            let ok = setError(forgotForm, 'email', EMAIL_RE.test(f.email.value.trim()) ? '' : 'Email không hợp lệ.');
            ok = setError(forgotForm, 'name', f.name.value.trim() ? '' : 'Vui lòng nhập họ tên.') && ok;
            ok = setError(forgotForm, 'password', f.password.value.length >= MIN_PASS ? '' : 'Mật khẩu cần ít nhất ' + MIN_PASS + ' ký tự.') && ok;
            ok = setError(forgotForm, 'password2', f.password2.value === f.password.value ? '' : 'Mật khẩu nhập lại không khớp.') && ok;
            if (!ok) { focusFirstError(forgotForm); return; }
            busy(forgotForm, true);
            try {
                await FS.auth.resetPassword(f.email.value, f.name.value, f.password.value);
                showAlert('Đặt lại mật khẩu thành công! Đang chuyển tới trang đăng nhập...', 'success');
                setTimeout(() => location.replace('dang-nhap.html'), 1200);
            } catch (err) {
                // Lỗi "trùng mật khẩu cũ" hiện ngay dưới ô mật khẩu mới
                if (/trùng/.test(err.message)) { setError(forgotForm, 'password', err.message); f.password.focus(); }
                else showAlert(err.message);
                busy(forgotForm, false);
            }
        });
    }
})();
