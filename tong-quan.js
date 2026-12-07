/* =====================================================================
   TRANG: TỔNG QUAN – hướng dẫn bắt đầu (người dùng mới), số liệu tháng,
   ghi chép nhanh, 50/30/20, biểu đồ 6 tháng, hạng mục, giao dịch gần đây,
   mục tiêu tiết kiệm
   ===================================================================== */
(function () {
    'use strict';
    const FS = window.FS;
    const me = FS.auth.current();
    if (!me) return;
    const $ = id => document.getElementById(id);
    const money = FS.fmt.money;
    const thisMonth = FS.fmt.today().slice(0, 7);
    let month = thisMonth;

    /* ---------- Lời chào theo giờ ---------- */
    const h = new Date().getHours();
    const buoi = h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
    $('greeting').textContent = buoi + ', ' + String(me.name || 'bạn').trim().split(/\s+/).pop() + '! Bạn đã sẵn sàng tiết kiệm chưa?';

    function prevMonth(ym, n) {
        const [y, m] = ym.split('-').map(Number);
        // n = 0 phải giữ nguyên tháng hiện tại (trước đây dùng (n || 1) nên bị lùi 1 tháng)
        const step = n === undefined ? 1 : n;
        const d = new Date(y, m - 1 - step, 1);
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    }

    function fillMonths() {
        const months = FS.db.months();
        if (!months.includes(month)) month = thisMonth;   // tháng đang xem không còn dữ liệu → về tháng này
        $('monthSelect').innerHTML = months.map(m => `<option value="${m}"${m === month ? ' selected' : ''}>${FS.fmt.month(m)}</option>`).join('');
    }

    function saveSetting(key, value) {
        const d = FS.db.load();
        d.settings[key] = value;
        FS.db.save(d);
    }

    /* ---------- 0A. Thông báo dữ liệu mẫu ----------
       Tài khoản tạo ở phiên bản cũ bị chèn sẵn dữ liệu mẫu → cho phép xóa 1 chạm.
       Không áp dụng cho tài khoản demo và chế độ khách (cố ý dùng dữ liệu mẫu). */
    function renderSampleNotice() {
        const d = FS.db.view();
        $('sampleNotice').hidden = me.guest || FS.isDemo(me) || !!d.settings.sampleNoticeHidden || !FS.db.isSampleOnly();
    }
    $('clearSampleBtn').addEventListener('click', async () => {
        if (!(await FS.confirm('Xóa toàn bộ ví, giao dịch và ngân sách mẫu để bắt đầu từ đầu?', 'Xóa dữ liệu mẫu', { title: 'Xóa dữ liệu mẫu' }))) return;
        FS.db.reset(false);
        FS.toast('Đã xóa dữ liệu mẫu. Bắt đầu ghi chép của riêng bạn nhé!', 'success');
    });
    $('keepSampleBtn').addEventListener('click', () => saveSetting('sampleNoticeHidden', true));

    /* ---------- 0B. Hướng dẫn bắt đầu (người dùng mới) ---------- */
    function renderOnboarding() {
        const d = FS.db.view();
        const steps = [
            { done: d.accounts.length > 0, title: 'Thêm tài khoản / ví đầu tiên',
              desc: 'Tiền mặt, thẻ ngân hàng, ví điện tử… kèm số dư bạn đang có.',
              action: '<a class="btn btn-sm btn-outline" href="tai-khoan.html#them">Thêm ví</a>' },
            { done: d.transactions.length > 0, title: 'Ghi khoản thu / chi đầu tiên',
              desc: 'Dùng form "Ghi chép mới" bên dưới hoặc nút "Thêm ghi chép mới" ở thanh bên.',
              action: '<button class="btn btn-sm btn-outline" type="button" data-onb="tx">Ghi chép</button>' },
            { done: d.settings.monthlyBudget > 0, title: 'Đặt ngân sách tháng',
              desc: 'FinStart sẽ cảnh báo khi bạn chi quá 80% / 100% ngân sách.',
              action: '<a class="btn btn-sm btn-outline" href="cai-dat.html#muc-tieu">Đặt ngân sách</a>' }
        ];
        const done = steps.filter(s => s.done).length;
        $('onboarding').hidden = done === steps.length || !!d.settings.onboardingHidden || !$('sampleNotice').hidden;
        $('onbProgress').textContent = done + '/' + steps.length + ' bước';
        $('onbSteps').innerHTML = steps.map((s, i) => `
            <li class="${s.done ? 'is-done' : ''}">
              <span class="onb-no" aria-hidden="true">${s.done ? '✓' : i + 1}</span>
              <div><strong>${s.title}</strong><small>${s.done ? 'Đã hoàn thành' : s.desc}</small></div>
              ${s.done ? '' : s.action}
            </li>`).join('');
    }
    $('onbSteps').addEventListener('click', e => { if (e.target.closest('[data-onb="tx"]')) FS.openTxModal(); });
    $('onbHide').addEventListener('click', () => saveSetting('onboardingHidden', true));

    /* ---------- 1. Thẻ tóm tắt ---------- */
    function renderStats() {
        const d = FS.db.view();
        const list = FS.db.byMonth(month);
        const s = FS.db.summary(list);
        const prev = FS.db.summary(FS.db.byMonth(prevMonth(month)));
        $('periodBadge').textContent = 'Kỳ ' + FS.fmt.month(month);

        $('incomeValue').innerHTML = money(s.thu).replace(' đ', '') + ' <small>VNĐ</small>';
        const sources = {};
        list.filter(t => t.type === 'thu').forEach(t => { sources[t.category] = (sources[t.category] || 0) + t.amount; });
        $('incomeDesc').textContent = Object.keys(sources).length
            ? 'Nguồn: ' + Object.entries(sources).map(([c, v]) => FS.category(c).name + ' (' + FS.fmt.short(v) + ')').join(', ')
            : 'Chưa có khoản thu nào trong tháng.';
        trend($('incomeTrend'), s.thu, prev.thu, false);

        $('expenseValue').innerHTML = money(s.chi).replace(' đ', '') + ' <small>VNĐ</small>';
        const budget = Number(d.settings.monthlyBudget) || 0;
        const pct = budget ? s.chi / budget * 100 : 0;
        $('expenseDesc').textContent = budget ? 'Đã dùng ' + pct.toFixed(1) + '% ngân sách ' + money(budget) : 'Chưa đặt ngân sách tháng (vào Cài đặt).';
        $('budgetBar').style.width = Math.min(100, pct) + '%';
        $('budgetBar').style.background = pct > 100 ? 'var(--danger)' : pct > 80 ? 'var(--warning)' : 'var(--primary)';
        trend($('expenseTrend'), s.chi, prev.chi, true);

        const total = FS.db.totalAssets();
        $('balanceValue').innerHTML = money(total).replace(' đ', '') + ' <small>VNĐ</small>';
        // Trước đây số dư 0 đ vẫn báo "An toàn" (vì 0 >= 0 × 50%) → sửa lại thứ tự kiểm tra
        const tag = $('balanceTag');
        const state = !d.accounts.length ? ['Chưa có ví', 'badge']
            : total < 0 ? ['Âm quỹ', 'badge badge-red']
            : total === 0 ? ['Chưa có số dư', 'badge']
            : budget && total < budget * 0.5 ? ['Cần chú ý', 'badge badge-yellow']
            : ['An toàn', 'badge badge-green'];
        tag.textContent = state[0];
        tag.className = state[1];
    }

    function trend(el, cur, prev, lowerIsGood) {
        el.hidden = !cur && !prev;                       // chưa có dữ liệu cả 2 tháng → ẩn nhãn
        if (!prev) { el.textContent = 'Tháng đầu'; el.className = 'badge'; return; }
        const p = Math.round((cur - prev) / prev * 100);
        const good = lowerIsGood ? p <= 0 : p >= 0;
        el.textContent = (p > 0 ? '+' : '') + p + '% so với tháng trước';
        el.className = 'badge ' + (good ? 'badge-green' : 'badge-red');
    }

    /* ---------- 2. Ghi chép nhanh ---------- */
    const qf = $('quickForm');
    let qType = 'chi';
    function fillQuick() {
        const cat = qf.category.value;
        qf.category.innerHTML = FS.CATEGORIES[qType].map(c => `<option value="${c.id}"${c.id === cat ? ' selected' : ''}>${c.emoji} ${c.name}</option>`).join('');
        const o = FS.accountOptions(qf.accountId.value);
        qf.accountId.innerHTML = o.html;
        $('qNoAcc').innerHTML = o.empty ? FS.noAccountHint() : '';
        $('qNoAcc').hidden = !o.empty;
        if (!qf.date.value) qf.date.value = FS.fmt.today();
    }
    $('quickType').addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        qType = b.dataset.value;
        $('quickType').querySelectorAll('button').forEach(x => {
            x.classList.toggle('active', x === b);
            x.setAttribute('aria-checked', String(x === b));
        });
        qf.category.value = '';
        fillQuick();
    });
    qf.addEventListener('submit', e => {
        e.preventDefault();
        const amount = FS.fmt.parseMoney(qf.amount.value);
        const err = FS.amountError(amount);
        if (err) { FS.toast(err, 'error'); qf.amount.focus(); return; }
        const newWallet = qf.accountId.value === FS.NEW_CASH;
        const ok = FS.db.saveTx({ type: qType, amount, category: qf.category.value, accountId: qf.accountId.value,
                                  note: qf.note.value.trim(), date: qf.date.value || FS.fmt.today(), time: FS.fmt.now() });
        if (!ok) return;
        qf.amount.value = ''; qf.note.value = '';
        FS.toast('Đã thêm giao dịch ' + FS.fmt.signed(amount, qType) + (newWallet ? ' vào "Ví tiền mặt" mới.' : ''), 'success');
    });

    /* ---------- 3. Phân bổ 50/30/20 ---------- */
    function renderAlloc() {
        const list = FS.db.byMonth(month);
        const s = FS.db.summary(list);
        const needs = list.filter(t => t.type === 'chi' && FS.category(t.category).group === 'thiet-yeu').reduce((a, t) => a + t.amount, 0);
        const wants = s.chi - needs;
        const save = Math.max(0, s.thu - s.chi);
        const base = s.thu || 1;
        $('allocMonth').textContent = FS.fmt.month(month);
        $('allocSpent').textContent = money(s.chi);
        const rows = [
            { name: 'Thiết yếu (Trọ, Ăn, Học, Đi lại)', value: needs, target: 50, color: 'var(--ink)' },
            { name: 'Giải trí & Bản thân', value: wants, target: 30, color: '#3a3f9a' },
            { name: 'Tích lũy & Mục tiêu', value: save, target: 20, color: 'var(--primary-light)' }
        ];
        $('allocList').innerHTML = rows.map(r => {
            const p = s.thu ? r.value / base * 100 : 0;
            return `<div class="alloc-item">
                <div class="alloc-title"><span>${r.name}</span><small><b>${p.toFixed(0)}%</b> / mục tiêu ${r.target}% • ${money(r.value)}</small></div>
                <div class="progress" role="progressbar" aria-label="${r.name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(Math.min(100, p))}"><span style="width:${Math.min(100, p)}%;background:${r.color}"></span><i class="target" style="left:${r.target}%"></i></div>
              </div>`;
        }).join('');

        const box = $('allocAlert');
        if (!s.thu && !s.chi) {
            box.className = 'alert-box info';
            box.innerHTML = '<strong>Chưa có dữ liệu trong tháng</strong><p>Ghi lại khoản thu (trợ cấp, lương part-time...) và khoản chi để FinStart tính tỷ lệ phân bổ 50/30/20.</p>';
        } else if (!s.thu) {
            box.className = 'alert-box warning';
            box.innerHTML = '<strong>Chưa có thu nhập trong tháng</strong><p>Ghi lại khoản thu (trợ cấp, lương part-time...) để FinStart tính tỷ lệ phân bổ.</p>';
        } else if (needs / base <= 0.55 && wants / base <= 0.32 && save / base >= 0.18) {
            box.className = 'alert-box success';
            box.innerHTML = '<strong>Bạn đang duy trì tỷ lệ 50-30-20 rất chuẩn xác!</strong><p>Giữ vững phong độ này thêm 3 tháng để hoàn thành Quỹ Dự phòng.</p>';
        } else {
            const tip = wants / base > 0.32 ? 'Khoản giải trí & mua sắm đang vượt 30% – thử áp dụng quy tắc 48 giờ trước khi mua.'
                : needs / base > 0.55 ? 'Chi thiết yếu đang cao – cân nhắc nấu ăn theo tuần hoặc ở ghép để giảm chi phí.'
                : 'Phần tích lũy dưới 20% – hãy trích tiết kiệm ngay khi nhận tiền.';
            box.className = 'alert-box warning';
            box.innerHTML = '<strong>Tỷ lệ chưa cân bằng</strong><p>' + tip + '</p>';
        }
    }

    /* ---------- 4. Biểu đồ 6 tháng ---------- */
    const tip = $('chartTip');
    let chartData = [];
    function renderChart() {
        const months = [];
        for (let i = 5; i >= 0; i--) months.push(prevMonth(month, i));
        chartData = months.map(m => Object.assign({ m }, FS.db.summary(FS.db.byMonth(m))));
        const peak = Math.max(...chartData.map(x => Math.max(x.thu, x.chi)));
        const max = Math.max(1, peak);
        $('chartEmpty').hidden = peak > 0;
        $('barChart').innerHTML = chartData.map((x, i) => `
            <div class="bar-group" tabindex="0" data-i="${i}" aria-label="${FS.fmt.month(x.m)}: thu ${money(x.thu)}, chi ${money(x.chi)}">
              <div class="bar in" style="height:${x.thu / max * 100}%"></div>
              <div class="bar out" style="height:${x.chi / max * 100}%"></div>
              <span class="bar-label">T${x.m.slice(5)}</span>
            </div>`).join('');
        tip.hidden = true;
    }
    // Gắn sự kiện 1 lần cho cả biểu đồ (trước đây gắn lại cho từng cột ở mỗi lần vẽ)
    function showTip(g, e) {
        const x = chartData[g.dataset.i]; if (!x) return;
        tip.innerHTML = `<b>${FS.fmt.month(x.m)}</b>Thu: ${money(x.thu)}<br>Chi: ${money(x.chi)}<br>Chênh lệch: ${FS.fmt.signed(x.net, x.net >= 0 ? 'thu' : 'chi')}`;
        tip.hidden = false;
        const r = g.getBoundingClientRect();
        const px = e && e.clientX ? e.clientX : r.left + r.width / 2;
        const py = e && e.clientY ? e.clientY : r.top;
        tip.style.left = Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, px + 12)) + 'px';
        tip.style.top = Math.max(8, py - tip.offsetHeight - 12) + 'px';
    }
    const chart = $('barChart');
    chart.addEventListener('mousemove', e => { const g = e.target.closest('.bar-group'); if (g) showTip(g, e); });
    chart.addEventListener('mouseleave', () => { tip.hidden = true; });
    chart.addEventListener('focusin', e => { const g = e.target.closest('.bar-group'); if (g) showTip(g); });
    chart.addEventListener('focusout', () => { tip.hidden = true; });
    window.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });

    /* ---------- 5. Hạng mục ---------- */
    function renderCats() {
        const sums = {};
        FS.db.byMonth(month).filter(t => t.type === 'chi').forEach(t => { sums[t.category] = (sums[t.category] || 0) + t.amount; });
        const rows = Object.entries(sums).sort((a, b) => b[1] - a[1]);
        const total = rows.reduce((a, r) => a + r[1], 0) || 1;
        $('catList').innerHTML = rows.length ? rows.map(([c, v]) => {
            const cat = FS.category(c);
            return `<li><span class="emoji">${cat.emoji}</span><span class="name">${cat.name}</span><span class="amt">${money(v)} <small class="text-muted">${Math.round(v / total * 100)}%</small></span>
                <div class="progress"><span style="width:${v / rows[0][1] * 100}%"></span></div></li>`;
        }).join('') : '<li class="empty-state"><strong>Chưa có khoản chi</strong>Tháng này bạn chưa ghi khoản chi nào.</li>';
    }

    /* ---------- 6. Giao dịch gần đây ---------- */
    function renderRecent() {
        const d = FS.db.view();
        const name = id => (d.accounts.find(a => a.id === id) || {}).name || '—';
        const list = FS.db.transactions().slice(0, 6);
        $('recentList').innerHTML = list.length ? list.map(t => {
            const c = FS.category(t.category);
            const cls = t.type === 'thu' ? 'money-in' : t.type === 'chi' ? 'money-out' : '';
            return `<li><span class="emoji">${c.emoji}</span>
                <div class="info"><strong>${FS.escape(t.note || c.name)}</strong><small>${FS.fmt.date(t.date)} ${t.time || ''} • ${FS.escape(t.type === 'chuyen' ? name(t.accountId) + ' → ' + name(t.toAccountId) : name(t.accountId))}</small></div>
                <b class="${cls}">${FS.fmt.signed(t.amount, t.type)}</b></li>`;
        }).join('') : '<li class="empty-state"><strong>Chưa có giao dịch</strong>Dùng form "Ghi chép mới" để bắt đầu.</li>';
    }

    /* ---------- 7. Mục tiêu tiết kiệm ---------- */
    function renderGoal() {
        const d = FS.db.view();
        const goal = Number(d.settings.savingGoal) || 0;
        const savingAccs = d.accounts.filter(a => a.type === 'Sổ tiết kiệm');
        const saved = savingAccs.reduce((s, a) => s + FS.db.balance(a.id, d), 0);
        const pct = goal ? Math.max(0, Math.min(100, Math.round(saved / goal * 100))) : 0;
        $('goalName').textContent = d.settings.savingGoalName || (goal ? 'Quỹ dự phòng' : 'Chưa đặt mục tiêu');
        $('goalRing').style.setProperty('--p', pct);
        $('goalPct').textContent = pct + '%';
        $('goalDesc').textContent = !goal
            ? 'Đặt tên và số tiền mục tiêu trong Cài đặt, rồi tạo tài khoản loại "Sổ tiết kiệm" để theo dõi tiến độ.'
            : !savingAccs.length
                ? 'Mục tiêu ' + money(goal) + '. Tạo tài khoản loại "Sổ tiết kiệm" để bắt đầu tích lũy.'
                : 'Đã tích lũy ' + money(saved) + ' / ' + money(goal) + (saved < goal ? ' – còn ' + money(goal - saved) + '.' : ' – hoàn thành! 🎉');
    }

    /* ---------- Nút tiêu đề ---------- */
    $('monthSelect').addEventListener('change', e => { month = e.target.value; renderAll(); });
    $('syncBtn').addEventListener('click', () => { renderAll(); FS.toast('Dữ liệu đã được đồng bộ.', 'success'); });
    $('statementBtn').addEventListener('click', () => {
        const list = FS.db.byMonth(month);
        if (!list.length) { FS.toast('Tháng này chưa có giao dịch để sao kê.', 'error'); return; }
        FS.exportCSV(list, 'sao-ke-' + month);
        FS.toast('Đã tải sao kê ' + FS.fmt.month(month) + '.', 'success');
    });

    function renderAll() {
        fillMonths(); fillQuick(); renderSampleNotice(); renderOnboarding();
        renderStats(); renderAlloc(); renderChart(); renderCats(); renderRecent(); renderGoal();
    }
    document.addEventListener('fs:change', renderAll);
    renderAll();
})();
