# FinStart – Website quản lý tài chính cho sinh viên

Đồ án môn **Thiết kế Web** · GVHD: **TS. Ngô Văn Bình**
Nhóm: Phạm Thu Hương · Đinh Minh Thư · Đỗ Thị Lan Hương · Võ Hải Sơn Trà · Tạ Thị Ánh Hồng

Website tĩnh (HTML + CSS + JavaScript thuần), không cần cài đặt, chạy được trên GitHub Pages.

## Chạy thử

- **Cách 1:** mở `index.html` bằng VS Code → chuột phải → **Open with Live Server**.
- **Cách 2:** bật GitHub Pages (Settings → Pages → Branch `main` / root) rồi mở link được cấp.
- **Tài khoản demo:** `demo@finstart.vn` / `finstart123` (có sẵn dữ liệu mẫu 3 tháng), hoặc tự đăng ký tài khoản mới.
- **Tài khoản mới bắt đầu trống** (không có ví, giao dịch, ngân sách điền sẵn). Muốn xem thử với dữ liệu mẫu: dùng chế độ khách, tài khoản demo hoặc *Cài đặt → Nạp dữ liệu mẫu*.
- **Thanh toán thử gói PRO / Chuyên sâu** (môi trường thử nghiệm, không trừ tiền thật):
  - Thẻ thành công: `4111 1111 1111 1111`, hạn bất kỳ trong tương lai (vd. `12/30`), CVV 3 số bất kỳ.
  - Thẻ bị từ chối: `4000 0000 0000 0002` – để kiểm tra gói **không** được kích hoạt khi thanh toán lỗi.
  - Ví điện tử: nhập số di động 10 số → *Gửi mã OTP* → mã hiện ngay trên màn hình (bản demo).

Chi tiết các thay đổi gần nhất: xem [CAP-NHAT-12-2026.md](CAP-NHAT-12-2026.md).

## Cấu trúc thư mục

```
index.html                    Trang chủ – Về dự án
pages/
├── tinh-nang.html            Tính năng
├── san-pham.html             Sản phẩm & bảng giá
├── blog.html                 Blog (lọc danh mục + tìm kiếm)
├── bai-viet-1..5.html        Các bài viết
├── dang-nhap.html            Đăng nhập
├── dang-ky.html              Đăng ký
├── quen-mat-khau.html        Quên mật khẩu
├── chinh-sach-bao-mat.html   Chính sách bảo mật dữ liệu
├── dieu-khoan-dich-vu.html   Điều khoản dịch vụ
├── quy-chuan-ma-hoa.html     Quy chuẩn mã hóa tài chính
├── ho-tro.html               Hỗ trợ 24/7 (FAQ + form liên hệ)
└── app/                      KHU VỰC SAU ĐĂNG NHẬP
    ├── tong-quan.html        Tổng quan (thẻ số liệu, 50/30/20, biểu đồ, mục tiêu)
    ├── tai-khoan.html        Tài khoản / ví (thêm, sửa, xóa, chuyển tiền, sao kê)
    ├── ghi-chep.html         Ghi chép thu chi (thêm, sửa, xóa, ghi hàng loạt)
    ├── lich-su.html          Lịch sử giao dịch (lọc, nhóm theo ngày, xuất CSV/Excel)
    └── cai-dat.html          Cài đặt (hồ sơ, ngân sách, mật khẩu, sao lưu, gói & thanh toán)
assets/
├── css/
│   ├── base.css              Biến màu, nút, form, card, bảng, modal (dùng chung)
│   ├── public.css            Header, footer, section – trang công khai
│   ├── app.css               Sidebar, topbar – khu bảng điều khiển
│   └── pages/*.css           CSS riêng từng trang
├── js/
│   ├── store.js              Dữ liệu (localStorage) + đăng ký/đăng nhập + xuất file
│   ├── layout.js             Sinh header/footer/sidebar dùng chung, toast, modal
│   ├── tx-form.js            Popup thêm/sửa giao dịch dùng chung
│   ├── posts.js              Danh sách bài viết blog
│   └── pages/*.js            JS riêng từng trang
├── icons/                    Icon nhóm thiết kế (FINSTARTicons + Material)
└── img/                      Ảnh, favicon
ban-goc-nhom/                 Toàn bộ code gốc của nhóm (giữ nguyên để đối chiếu)
```

## Quy ước để cả nhóm sửa dễ dàng

- **Màu sắc / font / bo góc:** chỉ sửa biến trong `assets/css/base.css` (mục 1). Màu chủ đạo `#006C49` lấy từ thiết kế Stitch.
- **Menu, header, footer, sidebar:** sửa **một chỗ** trong `assets/js/layout.js` – mọi trang tự cập nhật.
- **Thêm trang mới:** copy một trang cùng thư mục, đổi `data-page`, `<title>` và nội dung trong `<main>`.
- **Thêm bài blog:** tạo `pages/bai-viet-6.html` (copy từ bài 1) và thêm 1 dòng vào `assets/js/posts.js`.
- Mỗi file CSS/JS có **mục lục ở đầu file** và chia phần bằng `/* ===== */`.

## Tin từ Tạp chí Kinh tế - Luật và Ngân hàng (Blog)

Trang Blog có khu **"Tạp chí Kinh tế – Luật và Ngân hàng"** (Học viện Ngân hàng – [jelb.hvnh.edu.vn](https://jelb.hvnh.edu.vn/index.php/jelb)), tự cập nhật bài mới:

- `scripts/update-jelb.mjs` đọc nguồn Atom chính thức của tạp chí → ghi `assets/data/jelb.js` (không lưu email tác giả).
- `.github/workflows/update-jelb.yml` chạy script **mỗi giờ** trên GitHub Actions và tự commit khi có bài mới.
- Muốn cập nhật ngay: tab **Actions** trên GitHub → *Cập nhật tin Tạp chí…* → **Run workflow**, hoặc chạy `node scripts/update-jelb.mjs` trên máy.
- Trang Blog đang mở sẽ tự tải lại dữ liệu mỗi 10 phút, không cần F5.

## Lưu ý kỹ thuật

- Dữ liệu người dùng lưu trong **localStorage của trình duyệt** (không có máy chủ). Mật khẩu được băm SHA-256 + salt trước khi lưu. Dùng *Cài đặt → Tải bản sao lưu* để mang dữ liệu sang máy khác.
- Gói trả phí chỉ đổi qua `FS.auth.purchasePlan()` sau khi bước thanh toán báo thành công; hóa đơn chỉ lưu số thẻ dạng che (`•••• 1111`), **không bao giờ lưu số thẻ đầy đủ hay CVV**.
- Vì là web tĩnh, mọi kiểm tra (thanh toán, gói, mật khẩu) đều chạy trên trình duyệt – bản thật cần máy chủ và cổng thanh toán để xác nhận giao dịch.
- Tên file không dấu, không khoảng trắng để chạy ổn định trên GitHub Pages / mọi hệ điều hành.
