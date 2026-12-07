# Cập nhật FinStart – 12/2026 (sửa theo góp ý "phần cần chỉnh sửa TKW")

## A. Bốn lỗi trong góp ý

| # | Lỗi được báo | Nguyên nhân | Cách sửa |
|---|---|---|---|
| 1 | Đăng nhập lần đầu, trang **Tổng quan** đã có sẵn thu nhập, chi tiêu, số dư | `auth.js` đăng ký với `sampleData: true` → tài khoản mới bị chèn dữ liệu mẫu; `emptyData()` còn điền sẵn ngân sách 5.000.000 đ, mục tiêu 3.000.000 đ | Tài khoản mới **trống hoàn toàn** (0 ví, 0 giao dịch, ngân sách/mục tiêu = "chưa đặt"). Tổng quan có thẻ **"Bắt đầu với FinStart"** 3 bước (thêm ví → ghi chép → đặt ngân sách), tự ẩn khi xong |
| 2 | **Tài khoản**, **Ghi chép thu chi** hiện dữ liệu khi chưa nhập | Cùng nguyên nhân trên | Các trang hiện trạng thái trống có hướng dẫn: Tài khoản có nút tạo nhanh theo loại (Tiền mặt, Ngân hàng, Ví điện tử, Sổ tiết kiệm); Ghi chép / Lịch sử có nút "Thêm ghi chép đầu tiên". Người chưa có ví vẫn ghi chép được ngay: ô ví hiện "Ví tiền mặt (tạo mới)" và chỉ tạo ví khi người dùng bấm Lưu |
| 3 | Bấm nâng cấp **FinStart Pro** là lên Pro ngay, chưa thanh toán | `san-pham.js` gọi `updateProfile({ plan })` ngay khi xác nhận; đăng ký từ nút "Nâng cấp" cũng tự gán gói | Thêm **bước thanh toán** (thẻ ngân hàng có kiểm tra Luhn/hạn thẻ/CVV, hoặc ví điện tử + OTP). Gói **chỉ kích hoạt khi thanh toán thành công**; đóng popup hoặc thẻ bị từ chối → giữ gói cũ. Gói có hiệu lực 1 tháng, có hóa đơn trong Cài đặt, gia hạn / về gói miễn phí. `updateProfile()` không còn đổi được gói |
| 4 | Đổi mật khẩu nhập **giống mật khẩu cũ** vẫn được chấp nhận | Không có bước so sánh | Chặn ở cả giao diện và `store.js` (`changePassword`, `resetPassword` ở trang Quên mật khẩu). Lỗi hiện ngay dưới đúng ô nhập |

**Tài khoản tạo từ bản cũ:** nếu dữ liệu chỉ toàn dữ liệu mẫu, Tổng quan hiện thông báo có nút **"Xóa dữ liệu mẫu"**. Tài khoản đang ở gói PRO mà không có thanh toán (do lỗi cũ) được tự đưa về gói miễn phí kèm thông báo.

## B. Lỗi khác tự phát hiện & đã sửa

- **Nhãn bị mờ ở thẻ thống kê**: hình tròn trang trí đè lên nhãn "% so với tháng trước", "An toàn" → đưa xuống dưới nội dung.
- **Số dư 0 đ vẫn báo "An toàn"** (do `0 >= 0 × 50%`) → sửa thứ tự kiểm tra (Chưa có ví / Chưa có số dư / Âm quỹ / Cần chú ý / An toàn).
- **Đọc số tiền sai**: "12abc" bị hiểu là 12 đ, "50 nghìn" thành 50 đ, "1tr5" thành 1 đ → đọc chặt chẽ, hỗ trợ thêm `1tr5`, `2k5`, `2 triệu`, `50 nghìn`; chặn số quá lớn (> 10 tỷ).
- **Hiện "-0 đ", "+0 đ"** ở Lịch sử khi chưa có dữ liệu → bỏ dấu với số 0.
- **Chuông thông báo không cập nhật** sau khi thêm giao dịch (chỉ tính lúc mở trang) → cập nhật theo thời gian thực.
- **Đổi họ tên phải tải lại trang** để sidebar cập nhật → cập nhật ngay, không tải lại.
- **Popup focus nhầm** vào nút "Khoản chi" thay vì ô số tiền; đóng popup không trả focus về nút đã bấm → sửa, thêm giữ phím Tab trong popup.
- **Xuất CSV/Excel**: ghi chú bắt đầu bằng `=`, `+`, `-`, `@` có thể bị Excel chạy như công thức (CSV injection) → vô hiệu hóa; cột Ngày/Giờ để dạng chữ để Excel không đảo ngày/tháng; thu hồi link tải sau 1,5 giây (thu hồi ngay làm hỏng tải file trên Safari/Firefox).
- **Ghi dữ liệu thất bại không báo** (bộ nhớ đầy / bị chặn) → hiện thông báo lỗi.
- **Ô chọn tháng/tài khoản bị trống** khi tháng đang xem không còn dữ liệu → tự về giá trị mặc định.
- **Khôi phục sao lưu** làm mất liên kết giao dịch ↔ tài khoản khi id có ký tự lạ → giữ đúng liên kết; giới hạn file 5 MB; chọn lại cùng file vẫn được.
- **Đăng nhập từ link có `#them`** (vd. "Thêm giao dịch" ở trang Tính năng) bị mất `#them` → giữ lại, mở đúng popup sau khi đăng nhập.
- **Xác nhận "Thoát chế độ khách"** dùng nhầm nội dung "Xóa vĩnh viễn tài khoản" → sửa câu chữ.
- **Bấm ra nền hộp xác nhận khi đang mở popup khác** (vd. xác nhận khi chuyển tiền) làm trang phía sau bị mất khóa cuộn → sửa.
- **Khả năng truy cập**: thêm `role`/`aria-*` cho tab, popup, biểu đồ, thanh tiến độ; phím mũi tên chuyển tab Đăng nhập/Đăng ký; menu di động đóng khi bấm ra ngoài / Escape.

## C. Tối ưu hiệu năng & code sạch

- `FS.db.view()` – bộ nhớ đệm chỉ-đọc: chỉ phân tích JSON lại khi dữ liệu thật sự thay đổi (trước đây mỗi lần vẽ lại Tổng quan phải đọc và phân tích lại toàn bộ dữ liệu 17 lần). Ghi dữ liệu vẫn dùng `FS.db.load()` + `FS.db.save()`.
- Đếm giao dịch theo ví, tổng thu/chi theo ngày tính **một lần** thay vì lọc lại cả danh sách cho từng dòng.
- Gắn sự kiện **một lần** (ủy quyền sự kiện) cho biểu đồ, ghi chép hàng loạt, topbar – không nhân đôi trình nghe khi vẽ lại.
- Gom giá gói vào `FS.PLANS` (trước đây khai báo lặp ở 2 file); dữ liệu mẫu tách thành bảng hằng số dễ sửa.
- Đồng bộ giữa nhiều tab: tab khác ghi dữ liệu / đăng xuất → tab này cập nhật theo.

## D. Tính năng thêm

- Thanh toán gói (thẻ / ví điện tử + OTP), hóa đơn, gia hạn, về gói miễn phí, tự hết hạn sau 1 tháng; khách được hướng dẫn tạo tài khoản trước khi mua.
- Đăng ký có ô **Nhập lại mật khẩu**; Quên mật khẩu có ô nhập lại; nút **Hiện/Ẩn** mật khẩu; tùy chọn **Ghi nhớ đăng nhập**.
- Chặn trùng tên tài khoản; cảnh báo khi chuyển tiền vượt số dư nguồn; ví "Tạm khóa" không xuất hiện khi thêm giao dịch mới.

## E. Cách kiểm tra nhanh cho giảng viên

1. Đăng ký tài khoản mới → Tổng quan, Tài khoản, Ghi chép đều **trống** + có hướng dẫn bắt đầu.
2. Sản phẩm → **Nâng cấp ngay** → đóng popup: vẫn là gói Khởi đầu. Thử thẻ `4000 0000 0000 0002`: bị từ chối, gói không đổi. Thẻ `4111 1111 1111 1111`: thành công → gói PRO, hóa đơn ở Cài đặt.
3. Cài đặt → Đổi mật khẩu với mật khẩu mới = mật khẩu hiện tại → báo lỗi "Mật khẩu mới phải khác mật khẩu hiện tại".

> Thư mục `ban-goc-nhom/` giữ nguyên code gốc của nhóm để đối chiếu, không bị sửa.
